import { useEffect, useState } from "react";
import { Message, ChatSession, SupportedLanguage } from "./types";
import { translations } from "./locales";
import { encryptData, decryptData } from "./crypto";
import { 
  backupChatSession, 
  deleteBackupChatSession, 
  backupMessage, 
  loadCloudChatSessions, 
  loadCloudMessages, 
  auth, 
  db,
  createUserProfile,
  migrateOldChats
} from "./firebase";
import { onAuthStateChanged, signInWithPopup, signInWithRedirect, getRedirectResult, GoogleAuthProvider, signOut } from "firebase/auth";
import { collection, query, orderBy, onSnapshot } from "firebase/firestore";
import Sidebar from "./components/Sidebar";
import ChatInterface from "./components/ChatInterface";
import SettingsPanel from "./components/SettingsPanel";
import CreatorPortal from "./components/CreatorPortal";
import { motion, AnimatePresence } from "motion/react";
import { Sparkles, Loader2, Info, Globe } from "lucide-react";

export default function App() {
  const [lang, setLang] = useState<SupportedLanguage>("bn");
  const [activePanel, setActivePanel] = useState<"chat" | "settings" | "creator">("chat");
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [chatSessions, setChatSessions] = useState<ChatSession[]>([]);
  const [messagesMap, setMessagesMap] = useState<{ [chatId: string]: Message[] }>({});
  const [loadingAi, setLoadingAi] = useState(false);

  // Responsive Hamburger toggle
  const [isOpenMobile, setIsOpenMobile] = useState(false);

  // Environment status tags
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [syncEnabled, setSyncEnabled] = useState(true);
  const [firebaseUid, setFirebaseUid] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<any | null>(null);
  const [authenticating, setAuthenticating] = useState(true);
  const [isWebView, setIsWebView] = useState(false);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);

  // Notification Broadcast states
  const [activeNotification, setActiveNotification] = useState<any | null>(null);
  const [htmlModalContent, setHtmlModalContent] = useState<string | null>(null);
  const [htmlModalTitle, setHtmlModalTitle] = useState<string>("");

  // Global Session-safe Unlock States for Passcode Gating
  const [settingsUnlocked, setSettingsUnlocked] = useState(false);
  const [creatorUnlocked, setCreatorUnlocked] = useState(false);

  const t = translations[lang];

  // Helper ID generator
  const generateId = (prefix: string) => {
    return `${prefix}_${Math.random().toString(36).substring(2, 11)}_${Date.now()}`;
  };

  // Poll for notification broadcasts in real-time
  useEffect(() => {
    const seenBroadcasts = new Set<string>();
    
    try {
      const stored = localStorage.getItem("lume_seen_broadcasts");
      if (stored) {
        JSON.parse(stored).forEach((id: string) => seenBroadcasts.add(id));
      }
    } catch (e) {
      console.warn(e);
    }

    let initialLoadDone = false;

    const checkBroadcasts = async () => {
      try {
        const res = await fetch("/api/broadcasts");
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data) && data.length > 0) {
            const newest = data[0];
            
            if (!seenBroadcasts.has(newest.id)) {
              seenBroadcasts.add(newest.id);
              localStorage.setItem("lume_seen_broadcasts", JSON.stringify(Array.from(seenBroadcasts)));
              
              // Only alert if we've already done the initial query loop or if it's new
              if (initialLoadDone) {
                setActiveNotification(newest);
                try {
                  const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
                  const playNote = (freq: number, start: number, duration: number) => {
                    const osc = audioCtx.createOscillator();
                    const gain = audioCtx.createGain();
                    osc.type = "sine";
                    osc.frequency.setValueAtTime(freq, start);
                    gain.gain.setValueAtTime(0.08, start);
                    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
                    osc.connect(gain);
                    gain.connect(audioCtx.destination);
                    osc.start(start);
                    osc.stop(start + duration);
                  };
                  const now = audioCtx.currentTime;
                  playNote(880, now, 0.15); // A5
                  playNote(1174.66, now + 0.1, 0.35); // D6
                } catch (audioErr) {
                  console.log("Audio alert blocked by gesture rules.");
                }
              }
            }
          }
        }
      } catch (err) {
        console.warn("Poll broadcasts catalog offline:", err);
      } finally {
        initialLoadDone = true;
      }
    };

    checkBroadcasts();
    const timer = setInterval(checkBroadcasts, 5000);
    return () => clearInterval(timer);
  }, []);

  // ------------------------------------------------------------------
  // WEBVIEW DETECTION & SECURE OAUTH HELPERS
  // ------------------------------------------------------------------
  useEffect(() => {
    const checkIsWebView = () => {
      if (typeof window === "undefined" || !window.navigator) return false;
      
      // Bypass WebView restrictions if the user explicitly launched via secure browser button
      try {
        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.get("platform") === "browser") {
          return false;
        }
      } catch (e) {
        console.error("Failed to parse URL search params:", e);
      }

      const ua = window.navigator.userAgent || "";
      
      // Check if running inside an iframe (such as AI Studio preview iframe)
      const isIframe = window.self !== window.top;
      
      // Refined check for Android WebView to avoid false positives in standard mobile Chrome/Firefox
      const isAndroidWebView = /Android/i.test(ua) && (/Version\/[0-9.]+/i.test(ua) && (/; wv\)/i.test(ua) || /\swv\s/i.test(ua) || /WebView/i.test(ua)));
      
      // iOS WebView/Embedded checking
      const isIOSWebView = /(iPhone|iPod|iPad).*AppleWebKit(?!.*Safari)/i.test(ua);
      const isEmbeddedSocial = /FBAN|FBAV|Instagram|Twitter|LinkedIn|Pinterest|GSA/i.test(ua);
      
      return isIframe || isAndroidWebView || isIOSWebView || isEmbeddedSocial;
    };
    
    setIsWebView(checkIsWebView());
  }, []);

  const isMobileBrowser = () => {
    if (typeof window === "undefined" || !window.navigator) return false;
    const ua = window.navigator.userAgent || "";
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  };

  const normalizeAuthError = (error: any): string => {
    const code = error?.code || "";
    const msg = error?.message || "";
    if (code === "auth/popup-blocked") return "popup_blocked";
    if (code === "auth/popup-closed-by-user") return "popup_closed_by_user";
    if (code === "auth/network-request-failed" || msg.includes("network")) return "network-request-failed";
    if (code === "auth/unauthorized-domain") return "unauthorized-domain";
    if (code === "auth/disallowed-useragent" || msg.includes("disallowed_useragent")) return "disallowed_useragent";
    return msg || "unknown";
  };

  const getAuthErrorMessage = (code: string | null) => {
    if (!code) return null;
    if (code === "popup_blocked") {
      return lang === "bn"
        ? "গুগল সাইন-ইন পপআপ ব্রাউজার দ্বারা ব্লক করা হয়েছে। অনুগ্রহ করে এই সাইটের পপআপ অনুমোদিত করুন এবং পুনরায় চেষ্টা করুন।"
        : "Google sign-in popup was blocked by your browser. Please allow popups for this site and try again.";
    }
    if (code === "popup_closed_by_user") {
      return lang === "bn"
        ? "সাইন-ইন উইন্ডোটি সম্পন্ন হওয়ার পূর্বেই বন্ধ করা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।"
        : "The sign-in window was closed before completion. Please try logging in again.";
    }
    if (code === "network-request-failed") {
      return lang === "bn"
        ? "নেটওয়ার্ক ত্রুটি ঘটেছে। অনুগ্রহ করে আপনার ইন্টারনেট সংযোগটি চেক করুন এবং আবার চেষ্টা করুন।"
        : "A network error occurred. Please check your internet connection and try again.";
    }
    if (code === "unauthorized-domain") {
      return lang === "bn"
        ? "এই ডোমেইনটি ফায়ারবেস কনসোলে গুগল সাইন-ইনের জন্য অনুমোদিত নয়। অনুগ্রহ করে এটি অনুমোদিত ডোমেইনে যোগ করুন।"
        : "This domain is not authorized for Google Sign-In in the Firebase console. Please add this domain to the authorized domains list.";
    }
    if (code === "disallowed_useragent") {
      return lang === "bn"
        ? "নিরাপত্তা নীতির কারণে এমবেডেড ব্রাউজার বা ওয়েবভিউ-তে গুগল সাইন-ইন অনুমোদিত নয়। অনুগ্রহ করে এই অ্যাপটি একটি নিরাপদ ব্রাউজারে খুলুন।"
        : "Google Sign-In is not allowed inside embedded browsers or WebViews due to security policies. Please open this app in a secure browser.";
    }
    return lang === "bn"
      ? `প্রমাণীকরণ ব্যর্থ হয়েছে: ${code}`
      : `Authentication failed: ${code}`;
  };

  const getBypassUrl = () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("platform", "browser");
      return url.toString();
    } catch (e) {
      return window.location.href;
    }
  };

  const getLoginUrl = () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("action", "login");
      url.searchParams.set("platform", "browser");
      return url.toString();
    } catch (e) {
      return window.location.href;
    }
  };

  const handleOpenInBrowser = () => {
    window.open(getBypassUrl(), "_blank", "noopener,noreferrer");
  };

  // ------------------------------------------------------------------
  // LIFE CYCLES & ONLINE MONITOR
  // ------------------------------------------------------------------
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    // Initial local storage load as local fallback cache
    const storedSessions = localStorage.getItem("lume_sessions");
    if (storedSessions) {
      try {
        setChatSessions(JSON.parse(storedSessions));
      } catch (e) {
        console.error("Local sessions load failed:", e);
      }
    }

    const storedMessages = localStorage.getItem("lume_messages_map");
    if (storedMessages) {
      try {
        setMessagesMap(JSON.parse(storedMessages));
      } catch (e) {
        console.error("Local messages load failed:", e);
      }
    }

    // Set first chat session as active if available on boot
    const sessionsList: ChatSession[] = storedSessions ? JSON.parse(storedSessions) : [];
    if (sessionsList.length > 0) {
      setActiveChatId(sessionsList[0].chatId);
    }

    // Load initial language selection
    const savedLang = localStorage.getItem("lume_lang");
    if (savedLang === "en" || savedLang === "bn") {
      setLang(savedLang);
    }

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Sync state mutations to local storage
  useEffect(() => {
    localStorage.setItem("lume_lang", lang);
  }, [lang]);

  // Handle Firebase Auth loop with automatic persistent session restore and redirect support
  useEffect(() => {
    setAuthenticating(true);
    let authStateChecked = false;
    let redirectChecked = false;

    const checkFinished = () => {
      if (authStateChecked && redirectChecked) {
        setAuthenticating(false);
      }
    };

    // 1. Listen for auth state changes
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        console.log("[Lume Database Gating] Authenticated user ID:", user.uid);
        setFirebaseUid(user.uid);
        setCurrentUser(user);

        // Auto create user profile under users/{uid}
        await createUserProfile(user);

        // Run data migration (if old chats exist, move them to users/{uid}/chats)
        await migrateOldChats(user.uid);

        // Ensure cloud sync stays enabled for logged-in accounts
        setSyncEnabled(true);
        localStorage.setItem("lume_firebase_sync", "true");

        // Load cached/cloud data
        await loadCloudData(user.uid);
      } else {
        setCurrentUser(null);
        setFirebaseUid(null);
      }
      authStateChecked = true;
      checkFinished();
    });

    // 2. Check redirect results on mount
    const checkRedirect = async () => {
      try {
        const result = await getRedirectResult(auth);
        if (result) {
          console.log("[Lume Auth Engine] Google Redirect Sign-In Successful for user:", result.user.displayName);
          setCurrentUser(result.user);
          setFirebaseUid(result.user.uid);
          await createUserProfile(result.user);
          await migrateOldChats(result.user.uid);
          setSyncEnabled(true);
          localStorage.setItem("lume_firebase_sync", "true");
          await loadCloudData(result.user.uid);
        }
      } catch (error: any) {
        console.error("[Lume Auth Engine] Google Redirect Sign-In Failed:", error);
        const normalized = normalizeAuthError(error);
        setAuthErrorCode(normalized);
      } finally {
        redirectChecked = true;
        checkFinished();
      }
    };

    checkRedirect();

    return () => unsubscribe();
  }, []);

  // Trigger login automatically if action=login query parameter is present (which means we opened this in a secure default browser)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("action") === "login") {
        // Clean query parameter from URL to avoid loop/refresh issues
        const newUrl = new URL(window.location.href);
        newUrl.searchParams.delete("action");
        window.history.replaceState({}, document.title, newUrl.toString());

        const triggerAutoLogin = async () => {
          setAuthenticating(true);
          setAuthErrorCode(null);
          const provider = new GoogleAuthProvider();
          provider.setCustomParameters({
            prompt: "select_account"
          });

          try {
            const isMobile = isMobileBrowser();
            console.log(`[Lume Auth Engine] Auto-trigger secure login on secure browser. Mobile: ${isMobile}`);
            if (isMobile) {
              await signInWithRedirect(auth, provider);
            } else {
              const result = await signInWithPopup(auth, provider);
              console.log("[Lume Auth Engine] Google Sign-In Successful for user:", result.user.displayName);
              setCurrentUser(result.user);
              setFirebaseUid(result.user.uid);
              await createUserProfile(result.user);
              await migrateOldChats(result.user.uid);
              setSyncEnabled(true);
              localStorage.setItem("lume_firebase_sync", "true");
              await loadCloudData(result.user.uid);
            }
          } catch (error: any) {
            console.error("[Lume Auth Engine] Auto Google Sign-In Failed:", error);
            const normalized = normalizeAuthError(error);
            setAuthErrorCode(normalized);
          } finally {
            setAuthenticating(false);
          }
        };

        triggerAutoLogin();
      }
    } catch (e) {
      console.error("Failed to parse or handle auto-login query parameters:", e);
    }
  }, []);

  // Real-time synchronization of chat history lists via Firestore Snapshot listeners
  useEffect(() => {
    if (!firebaseUid) return;

    console.log("[Lume DB Engine] Initiating real-time Firestore chats listener...");
    
    const chatsColRef = collection(db, "users", firebaseUid, "chats");
    const chatsQuery = query(chatsColRef, orderBy("updatedAt", "desc"));
    
    const unsubscribeChats = onSnapshot(chatsQuery, (snapshot) => {
      const cloudSessions: ChatSession[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        cloudSessions.push({
          chatId: data.chatId,
          title: data.title,
          model: data.model || "Lume V3 Core",
          pinned: data.pinned || false,
          archived: data.archived || false,
          createdAt: data.createdAt?.seconds ? data.createdAt.seconds * 1000 : (typeof data.createdAt === 'number' ? data.createdAt : Date.now()),
          updatedAt: data.updatedAt?.seconds ? data.updatedAt.seconds * 1000 : (typeof data.updatedAt === 'number' ? data.updatedAt : Date.now()),
        });
      });

      setChatSessions(cloudSessions);
      localStorage.setItem("lume_sessions", JSON.stringify(cloudSessions));

      if (cloudSessions.length > 0 && !activeChatId) {
        setActiveChatId(cloudSessions[0].chatId);
      }
    }, (error) => {
      console.error("[Lume Sync Engine] Snapshot chats listen failed:", error);
    });

    return () => {
      unsubscribeChats();
    };
  }, [firebaseUid]);

  // Real-time synchronization of messages inside the active conversation
  useEffect(() => {
    if (!firebaseUid || !activeChatId) return;

    console.log(`[Lume DB Engine] Subscribing to real-time messages for chat: ${activeChatId}`);

    const messagesColRef = collection(db, "users", firebaseUid, "chats", activeChatId, "messages");
    
    const unsubscribeMessages = onSnapshot(messagesColRef, (snapshot) => {
      const msgs: Message[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        msgs.push({
          id: docSnap.id,
          text: data.text || data.content || "",
          sender: data.sender || (data.role === "user" ? "user" : "bot"),
          createdAt: data.createdAt || (data.timestamp?.seconds ? data.timestamp.seconds * 1000 : Date.now()),
        });
      });

      // Sort chronologically
      const sortedMsgs = msgs.sort((a, b) => a.createdAt - b.createdAt);

      setMessagesMap(prevMap => {
        const updated = { ...prevMap, [activeChatId]: sortedMsgs };
        localStorage.setItem("lume_messages_map", JSON.stringify(updated));
        return updated;
      });
    }, (error) => {
      console.error("[Lume Sync Engine] Snapshot messages listen failed:", error);
    });

    return () => {
      unsubscribeMessages();
    };
  }, [firebaseUid, activeChatId]);

  const handleSignInWithGoogle = async () => {
    if (!isOnline) return;
    
    const isIframe = window.self !== window.top;
    
    // Safety check - never attempt Google OAuth inside embedded iframe or WebViews
    if (isIframe || isWebView) {
      console.log("[Lume Auth Engine] Inside embedded preview/WebView. Redirecting to default secure browser...");
      const secureUrl = getLoginUrl();
      const newWindow = window.open(secureUrl, "_blank", "noopener,noreferrer");
      if (!newWindow) {
        // Fallback if window.open was blocked by popup blocker
        window.location.href = secureUrl;
      }
      return;
    }

    setAuthenticating(true);
    setAuthErrorCode(null);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({
      prompt: "select_account"
    });

    try {
      const isMobile = isMobileBrowser();
      console.log(`[Lume Auth Engine] Starting login sequence. Target: ${isMobile ? "Mobile Redirect" : "Desktop Popup"}`);

      if (isMobile) {
        await signInWithRedirect(auth, provider);
      } else {
        const result = await signInWithPopup(auth, provider);
        console.log("[Lume Auth Engine] Google Sign-In Successful for user:", result.user.displayName);
        setCurrentUser(result.user);
        setFirebaseUid(result.user.uid);
        await createUserProfile(result.user);
        await migrateOldChats(result.user.uid);
        setSyncEnabled(true);
        localStorage.setItem("lume_firebase_sync", "true");
        await loadCloudData(result.user.uid);
      }
    } catch (error: any) {
      console.error("[Lume Auth Engine] Google Sign-In Failed:", error);
      const normalized = normalizeAuthError(error);
      setAuthErrorCode(normalized);
    } finally {
      setAuthenticating(false);
    }
  };

  const handleSignOut = async () => {
    setAuthenticating(true);
    try {
      await signOut(auth);
      console.log("[Lume Auth Engine] User signed out.");
      setCurrentUser(null);
      setFirebaseUid(null);
      
      // Reset local cache pointers and active lists
      localStorage.removeItem("lume_sessions");
      localStorage.removeItem("lume_messages_map");
      setChatSessions([]);
      setMessagesMap({});
      setActiveChatId(null);
    } catch (error) {
      console.error("[Lume Auth Engine] Sign Out Failed:", error);
    } finally {
      setAuthenticating(false);
    }
  };

  // Load and merge backup files from Firebase
  const loadCloudData = async (uid: string) => {
    try {
      console.log("[Lume DB Engine] Syncing remote backups...");
      const cloudSessions = await loadCloudChatSessions(uid);
      if (cloudSessions.length > 0) {
        setChatSessions(cloudSessions);
        localStorage.setItem("lume_sessions", JSON.stringify(cloudSessions));

        // Sync messages for loaded sessions
        const newMap: { [chatId: string]: Message[] } = { ...messagesMap };
        for (const s of cloudSessions) {
          const cmsgs = await loadCloudMessages(s.chatId, uid);
          newMap[s.chatId] = cmsgs;
        }
        setMessagesMap(newMap);
        localStorage.setItem("lume_messages_map", JSON.stringify(newMap));

        // Adjust active link pointer
        if (cloudSessions.length > 0) {
          setActiveChatId(cloudSessions[0].chatId);
        }
      }
    } catch (e) {
      console.warn("Could not synchronize cloud data on load:", e);
    }
  };

  // ------------------------------------------------------------------
  // INTERACTION WORKFLOWS
  // ------------------------------------------------------------------

  // 1. Create New Chat Session
  const handleNewChat = () => {
    const defaultTitle = lang === "bn" ? "নতুন এআই কথোপকথন" : "New AI Session";
    const newSession: ChatSession = {
      chatId: generateId("session"),
      title: defaultTitle,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      pinned: false,
      archived: false,
      model: "Lume V3 Core"
    };

    const updatedSessions = [newSession, ...chatSessions];
    setChatSessions(updatedSessions);
    localStorage.setItem("lume_sessions", JSON.stringify(updatedSessions));

    const updatedMap = { ...messagesMap, [newSession.chatId]: [] };
    setMessagesMap(updatedMap);
    localStorage.setItem("lume_messages_map", JSON.stringify(updatedMap));

    setActiveChatId(newSession.chatId);
    setActivePanel("chat");

    // Sync backup to Cloud database
    if (syncEnabled && firebaseUid && isOnline) {
      backupChatSession(newSession.chatId, newSession.title, firebaseUid);
    }
  };

  // 2. Delete Chat Session
  const handleDeleteChat = async (chatId: string) => {
    const updatedSessions = chatSessions.filter((s) => s.chatId !== chatId);
    setChatSessions(updatedSessions);
    localStorage.setItem("lume_sessions", JSON.stringify(updatedSessions));

    const updatedMap = { ...messagesMap };
    delete updatedMap[chatId];
    setMessagesMap(updatedMap);
    localStorage.setItem("lume_messages_map", JSON.stringify(updatedMap));

    if (activeChatId === chatId) {
      setActiveChatId(updatedSessions.length > 0 ? updatedSessions[0].chatId : null);
    }

    // Cloud sync deletion
    if (syncEnabled && firebaseUid && isOnline) {
      await deleteBackupChatSession(chatId, firebaseUid);
    }
  };

  // 3. Pin Chat Session
  const handlePinChat = async (chatId: string) => {
    const updatedSessions = chatSessions.map((s) => {
      if (s.chatId === chatId) {
        const nextPinned = !s.pinned;
        if (syncEnabled && firebaseUid && isOnline) {
          backupChatSession(chatId, s.title, firebaseUid, s.model || "Lume V3 Core", nextPinned, s.archived || false, s.createdAt);
        }
        return { ...s, pinned: nextPinned };
      }
      return s;
    });
    setChatSessions(updatedSessions);
    localStorage.setItem("lume_sessions", JSON.stringify(updatedSessions));
  };

  // 4. Archive Chat Session
  const handleArchiveChat = async (chatId: string) => {
    const updatedSessions = chatSessions.map((s) => {
      if (s.chatId === chatId) {
        const nextArchived = !s.archived;
        if (syncEnabled && firebaseUid && isOnline) {
          backupChatSession(chatId, s.title, firebaseUid, s.model || "Lume V3 Core", s.pinned || false, nextArchived, s.createdAt);
        }
        return { ...s, archived: nextArchived };
      }
      return s;
    });
    setChatSessions(updatedSessions);
    localStorage.setItem("lume_sessions", JSON.stringify(updatedSessions));
  };

  // 5. Sender pipeline (Transmitting messages through secure server proxy)
  const handleSendMessage = async (text: string) => {
    if (!activeChatId) return;

    // A. Encrypt client payload line before writing to memory
    const encryptedUserText = encryptData(text);
    const userMsgId = generateId("msg_user");
    const userMessageCount = Date.now();
    const newUserMsg: Message = {
      id: userMsgId,
      sender: "user",
      text: encryptedUserText,
      createdAt: userMessageCount
    };

    // B. Append output immediately
    const currentChatMsgs = messagesMap[activeChatId] || [];
    const updatedMsgs = [...currentChatMsgs, newUserMsg];
    
    // Auto rename session based on first message
    let updatedSessions = [...chatSessions];
    const sessionIdx = updatedSessions.findIndex((s) => s.chatId === activeChatId);
    if (sessionIdx !== -1 && currentChatMsgs.length === 0) {
      updatedSessions[sessionIdx].title = text.slice(0, 32) + (text.length > 32 ? "..." : "");
      updatedSessions[sessionIdx].updatedAt = Date.now();
      setChatSessions(updatedSessions);
      localStorage.setItem("lume_sessions", JSON.stringify(updatedSessions));

      if (syncEnabled && firebaseUid && isOnline) {
        backupChatSession(activeChatId, updatedSessions[sessionIdx].title, firebaseUid);
      }
    }

    const updatedMap = { ...messagesMap, [activeChatId]: updatedMsgs };
    setMessagesMap(updatedMap);
    localStorage.setItem("lume_messages_map", JSON.stringify(updatedMap));

    // Write to Firestore if cloud sync fits
    if (syncEnabled && firebaseUid && isOnline) {
      backupMessage(activeChatId, userMsgId, encryptedUserText, "user", firebaseUid);
    }

    // C. Handle Offline Status fallback directly in client
    if (!isOnline) {
      setLoadingAi(true);
      setTimeout(() => {
        const botMsgId = generateId("msg_bot");
        const botOfflineReply = lang === "bn"
          ? "শিপু এআই (ShiPu Ai) অফলাইনে আছে। আপনার অনুরোধটি ক্যাশ করা হয়েছে। পুনরায় ইন্টারনেট সংযোগ হলে লুমি ভি৩-সার্ভারের সাথে সিঙ্ক হবে।"
          : "ShiPu Ai is currently running in oflline mode. Your message is cached. We will cycle this once you are online again.";
        const encryptedBotText = encryptData(botOfflineReply);
        const newBotMsg: Message = {
          id: botMsgId,
          sender: "bot",
          text: encryptedBotText,
          createdAt: Date.now()
        };

        const finalMsgs = [...updatedMsgs, newBotMsg];
        const finalMap = { ...updatedMap, [activeChatId]: finalMsgs };
        setMessagesMap(finalMap);
        localStorage.setItem("lume_messages_map", JSON.stringify(finalMap));
        setLoadingAi(false);
      }, 1000);
      return;
    }

    // D. Online Proxy Ingress Flow
    setLoadingAi(true);
    try {
      // Decode previous history items to send securely to private proxy backend
      // Map up to the last 15 localized dialogue turns
      const previousTurns = currentChatMsgs.slice(-15).map((m) => ({
        role: m.sender === "user" ? "user" : "assistant",
        content: decryptData(m.text)
      }));

      // Append present turn
      const payloadMessages = [...previousTurns, { role: "user", content: text }];

      // Fetch masked response from private route
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: payloadMessages })
      });

      if (!res.ok) {
        throw new Error("Sovereign proxy pipeline failed");
      }

      const proxyResponse = await res.json();
      const botResponseRaw = proxyResponse.reply || "Error processing neural weights";

      // Encrypt bot message before writing to browser storage
      const encryptedBotText = encryptData(botResponseRaw);
      const botMsgId = generateId("msg_bot");
      const newBotMsg: Message = {
        id: botMsgId,
        sender: "bot",
        text: encryptedBotText,
        createdAt: Date.now()
      };

      const finalMsgs = [...updatedMsgs, newBotMsg];
      const finalMap = { ...updatedMap, [activeChatId]: finalMsgs };
      setMessagesMap(finalMap);
      localStorage.setItem("lume_messages_map", JSON.stringify(finalMap));

      // Backup bot message to Firestore
      if (syncEnabled && firebaseUid) {
        backupMessage(activeChatId, botMsgId, encryptedBotText, "bot", firebaseUid);
      }
    } catch (err) {
      console.error("[Lume Ingress Gating] Gateway error on chat proxy:", err);
      
      const errorMsg = lang === "bn"
        ? "শিপু এআই (Lume V3) সিগন্যাল ট্রিগার ব্যর্থ হয়েছে। আপনার প্রক্সি এপিআই সেটিংস এবং কি রোটেশন ডাটা চেক করতে সেটিংস পেজে যান।"
        : "Failed to connect to ShiPu Ai core proxy. Please visit the settings page to certify your key rotation preferences.";
      
      const encryptedErrText = encryptData(errorMsg);
      const botMsgId = generateId("msg_bot");
      const newBotMsg: Message = {
        id: botMsgId,
        sender: "bot",
        text: encryptedErrText,
        createdAt: Date.now()
      };

      const finalMsgs = [...updatedMsgs, newBotMsg];
      const finalMap = { ...updatedMap, [activeChatId]: finalMsgs };
      setMessagesMap(finalMap);
      localStorage.setItem("lume_messages_map", JSON.stringify(finalMap));
    } finally {
      setLoadingAi(false);
    }
  };

  const activeMessages = activeChatId ? messagesMap[activeChatId] || [] : [];

  // Authenticating State View
  if (authenticating) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-[#0d0d0d] text-white p-6 relative font-sans">
        <div className="absolute inset-0 bg-[radial-gradient(#2f2f2f_1px,transparent_1px)] [background-size:16px_16px] opacity-20 pointer-events-none" />
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="text-center space-y-4"
        >
          <Loader2 className="w-10 h-10 animate-spin text-white mx-auto" />
          <p className="text-xs text-[#808080] font-mono tracking-wider uppercase">
            {lang === "bn" ? "নিরাপদ সেশন ভেরিফিকেশন..." : "Securing isolated session..."}
          </p>
        </motion.div>
      </div>
    );
  }

  // Not Logged In View - ChatGPT-styled minimal premium login screen
  if (!currentUser) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-[#0d0d0d] text-white p-6 relative font-sans">
        {/* Subtle grid background */}
        <div className="absolute inset-0 bg-[radial-gradient(#2f2f2f_1px,transparent_1px)] [background-size:16px_16px] opacity-20 pointer-events-none" />
        
        {/* Language selector in top right */}
        <div className="absolute top-6 right-6 z-10">
          <button
            onClick={() => {
              const nextLang = lang === "en" ? "bn" : "en";
              setLang(nextLang);
              localStorage.setItem("lume_lang", nextLang);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#171717] hover:bg-[#212121] text-xs font-semibold text-[#ececec] border border-[#2f2f2f] rounded-xl transition cursor-pointer"
            id="lang-selector-btn"
          >
            <Globe className="w-3.5 h-3.5 text-[#b4b4b4]" />
            <span>{lang === "en" ? "বাংলা" : "English"}</span>
          </button>
        </div>

        {/* Minimal Centered Card */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="w-full max-w-md text-center space-y-8 z-10"
        >
          {/* Brand Identity Accent */}
          <div className="space-y-3">
            <div className="mx-auto w-16 h-16 rounded-2xl bg-gradient-to-tr from-zinc-800 to-zinc-900 border border-[#2f2f2f] flex items-center justify-center shadow-lg">
              <Sparkles className="w-8 h-8 text-white animate-pulse" />
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-white mt-4">
              {lang === "bn" ? "শিপু এআই" : "ShiPu Ai"}
            </h1>
            <p className="text-sm text-[#808080] max-w-sm mx-auto font-normal leading-relaxed">
              {lang === "bn" 
                ? "শিপু এআই-তে আপনাকে স্বাগতম। আপনার চ্যাট ও এপিআই সেটিংস গুগল ক্লাউডের মাধ্যমে সম্পূর্ণ সুরক্ষিতভাবে ব্যাকআপ ও সিঙ্ক করুন।"
                : "Welcome to ShiPu Ai workspace. Access your private, end-to-end encrypted neural conversation sandbox synced with Google Cloud."}
            </p>
          </div>

          {/* Centered Premium Login Button */}
          <div className="bg-[#171717]/60 border border-[#2f2f2f] rounded-2xl p-6 shadow-xl backdrop-blur-md space-y-4">
            {authErrorCode && (
              <div className="flex items-start gap-3 bg-rose-500/10 border border-rose-500/20 rounded-xl p-4 text-left">
                <Info className="w-5 h-5 text-rose-500 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <h3 className="text-sm font-semibold text-rose-400">
                    {lang === "bn" ? "প্রমাণীকরণ ত্রুটি" : "Authentication Error"}
                  </h3>
                  <p className="text-xs text-[#b4b4b4] leading-relaxed mt-1">
                    {getAuthErrorMessage(authErrorCode)}
                  </p>
                  <button
                    onClick={() => setAuthErrorCode(null)}
                    className="text-[10px] text-rose-400 hover:underline mt-2 font-medium cursor-pointer"
                  >
                    {lang === "bn" ? "ত্রুটি সরান" : "Dismiss"}
                  </button>
                </div>
              </div>
            )}

            <button
              onClick={handleSignInWithGoogle}
              disabled={!isOnline}
              className="flex items-center justify-center gap-3 w-full bg-white hover:bg-[#ececec] text-black font-semibold text-sm px-5 py-3.5 rounded-xl transition-all shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed hover:scale-[1.01] active:scale-[0.99]"
              id="main-google-login-btn"
            >
              <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              <span>{t.google_signin}</span>
            </button>

            {/* If inside WebView or Iframe, show a helpful, polished inline explanation badge */}
            {(isWebView || window.self !== window.top) && (
              <div className="space-y-3 pt-2 text-left">
                <div className="flex items-start gap-2.5 bg-amber-500/10 border border-amber-500/20 rounded-xl p-3">
                  <Info className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-semibold text-amber-400">
                      {lang === "bn" ? "নিরাপদ সাইন-ইন লিংক" : "Secure Sign-In Enforced"}
                    </h4>
                    <p className="text-[11px] text-[#b4b4b4] leading-relaxed mt-0.5">
                      {lang === "bn"
                        ? "নিরাপত্তা নীতিমালার কারণে এমবেডেড ভিউ বা আইফ্রেমে সরাসরি গুগল লগইন করা যাবে না। ওপরে 'Sign in with Google' বাটনে চাপ দিলে সাইন-ইন স্ক্রিনটি আপনার ডিভাইসের মূল নিরাপদ ব্রাউজারে ওপেন হবে।"
                        : "To comply with security policies, Google Authentication cannot be run directly in embedded frames or WebViews. Clicking 'Sign in with Google' will securely launch the flow in your default browser."}
                    </p>
                  </div>
                </div>

                {/* Provide copyable helper link just in case */}
                <div className="flex items-center justify-between gap-2 p-2.5 bg-[#212121]/30 border border-[#2f2f2f] rounded-xl">
                  <span className="text-[10px] font-mono text-[#808080] truncate max-w-[180px]">
                    {getBypassUrl()}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleOpenInBrowser}
                      className="text-[10px] text-white hover:underline cursor-pointer font-medium"
                    >
                      {lang === "bn" ? "ব্রাউজারে খুলুন" : "Open Browser"}
                    </button>
                    <span className="text-[#2f2f2f] text-xs">|</span>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(getBypassUrl());
                        alert(lang === "bn" ? "লিংক কপি হয়েছে!" : "Link copied to clipboard!");
                      }}
                      className="text-[10px] text-white hover:underline cursor-pointer font-medium"
                    >
                      {lang === "bn" ? "কপি করুন" : "Copy"}
                    </button>
                  </div>
                </div>
              </div>
            )}
            
            {!isOnline && (
              <p className="text-[11px] text-amber-500 font-medium">
                {lang === "bn" 
                  ? "সাইন-ইন করার জন্য ইন্টারনেট সংযোগ প্রয়োজন।" 
                  : "Active internet connection is required to sign in."}
              </p>
            )}
          </div>

          {/* Subtle design footer */}
          <div className="text-[10px] text-[#808080] font-mono tracking-wide leading-relaxed">
            <p>ShiPu Ai © 2026 • LumeTech Co. Ltd.</p>
          </div>
        </motion.div>
      </div>
    );
  }

  // Logged-in Main App View
  return (
    <div className="flex h-screen bg-[#212121] text-[#ececec] overflow-hidden font-sans select-none">
      
      {/* Sidebar Component */}
      <Sidebar
        lang={lang}
        setLang={setLang}
        activeChatId={activeChatId}
        setActiveChatId={setActiveChatId}
        chatSessions={chatSessions}
        onNewChat={handleNewChat}
        onDeleteChat={handleDeleteChat}
        onPinChat={handlePinChat}
        onArchiveChat={handleArchiveChat}
        activePanel={activePanel}
        setActivePanel={setActivePanel}
        isOnline={isOnline}
        syncEnabled={syncEnabled}
        isOpenMobile={isOpenMobile}
        setIsOpenMobile={setIsOpenMobile}
        currentUser={currentUser}
        onSignInWithGoogle={handleSignInWithGoogle}
        onSignOut={handleSignOut}
      />

      {/* Main app panel wrapper */}
      <main className="flex-1 flex flex-col h-full relative p-0 lg:p-4 overflow-hidden bg-zinc-950">
        
        {/* Offline Global Warning strip */}
        <AnimatePresence>
          {!isOnline && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="bg-[#171717] border border-[#2f2f2f] rounded-xl p-3 px-4 mb-4 flex items-center gap-3 text-orange-400 text-xs overflow-hidden z-20 font-medium"
            >
              <Info className="w-4.5 h-4.5 flex-shrink-0 text-orange-500" />
              <span>{t.offline_notice}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Authenticating/syncing overlay */}
        <AnimatePresence>
          {authenticating && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute top-2 right-4 text-[10px] text-[#808080] font-mono flex items-center gap-1.5 z-30"
            >
              <Loader2 className="w-3 h-3 animate-spin text-[#808080]" />
              <span>{lang === "bn" ? "প্রক্সি ডাটাবেজ সুরক্ষায় সিঙ্ক হচ্ছে..." : "Syncing credentials..."}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Dynamic Display Panel Switch Routing */}
        <div className="flex-1 h-full min-h-0">
          <AnimatePresence mode="wait">
            {activePanel === "chat" && (
              <motion.div
                key="chat_stage"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.25 }}
                className="h-full"
              >
                <ChatInterface
                  lang={lang}
                  activeChatId={activeChatId}
                  messages={activeMessages}
                  loading={loadingAi}
                  onSendMessage={handleSendMessage}
                  syncEnabled={syncEnabled}
                  setIsOpenMobile={setIsOpenMobile}
                />
              </motion.div>
            )}

            {activePanel === "settings" && (
              <motion.div
                key="settings_stage"
                className="h-full overflow-y-auto"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <SettingsPanel
                  lang={lang}
                  syncEnabled={syncEnabled}
                  setSyncEnabled={setSyncEnabled}
                  isUnlocked={settingsUnlocked}
                  setIsUnlocked={setSettingsUnlocked}
                  onKeysSaved={() => {
                    console.log("Sovereign proxy configurations re-cached.");
                  }}
                  currentUser={currentUser}
                  onSignInWithGoogle={handleSignInWithGoogle}
                  onSignOut={handleSignOut}
                  isOnline={isOnline}
                />
              </motion.div>
            )}

            {activePanel === "creator" && (
              <motion.div
                key="creator_stage"
                className="h-full overflow-y-auto"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <CreatorPortal
                  lang={lang}
                  isUnlocked={creatorUnlocked}
                  setIsUnlocked={setCreatorUnlocked}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Floating Real-time Push Notification Alert Banner */}
      <AnimatePresence>
        {activeNotification && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            className="fixed top-4 left-1/2 -translate-x-1/2 w-[90%] max-w-md bg-[#171717] border border-[#2f2f2f] rounded-2xl p-4.5 shadow-lg z-50 flex items-start gap-3.5 text-left"
          >
            <div className="w-8 h-8 bg-[#2f2f2f] border border-[#383838] rounded-full flex items-center justify-center text-white flex-shrink-0">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div className="flex-1 space-y-1">
              <span className="text-[10px] font-mono font-medium tracking-wide text-[#808080] uppercase flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full" />
                {lang === "bn" ? "নতুন ব্রডকাস্ট বিজ্ঞপ্তি" : "Live Broadcast Bulletin"}
              </span>
              <h4 className="text-xs font-semibold text-white leading-snug">
                {lang === "bn" ? activeNotification.title_bn || activeNotification.title : activeNotification.title}
              </h4>
              <p className="text-[11px] text-[#b4b4b4] leading-normal">
                {lang === "bn" ? activeNotification.body_bn || activeNotification.body : activeNotification.body}
              </p>
              <div className="flex items-center gap-2 pt-2.5">
                <button
                  onClick={() => {
                    const type = activeNotification.actionType;
                    if (type === "chat") {
                      setActivePanel("chat");
                    } else if (type === "settings") {
                      setActivePanel("settings");
                    } else if (type === "creator") {
                      setActivePanel("creator");
                    } else if (type === "url") {
                      window.open(activeNotification.actionUrl, "_blank", "noopener,noreferrer");
                    } else if (type === "html") {
                      setHtmlModalTitle(lang === "bn" ? activeNotification.title_bn || activeNotification.title : activeNotification.title);
                      setHtmlModalContent(activeNotification.actionHtml);
                    }
                    setActiveNotification(null);
                  }}
                  className="text-[10px] px-3.5 py-1.5 bg-white hover:bg-[#ececec] text-black font-semibold rounded-lg cursor-pointer transition uppercase tracking-wider"
                >
                  <span>{lang === "bn" ? "বিস্তারিত দেখুন" : "View Details"}</span>
                  <span>→</span>
                </button>
                <button
                  onClick={() => setActiveNotification(null)}
                  className="text-[10px] px-3 py-1.5 bg-[#2f2f2f] hover:bg-[#383838] text-gray-300 font-medium rounded-lg cursor-pointer transition border border-[#383838]"
                >
                  {lang === "bn" ? "বন্ধ করুন" : "Close"}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Custom HTML Code Renderer Page Modal */}
      <AnimatePresence>
        {htmlModalContent !== null && (
          <div className="fixed inset-0 bg-black/85 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="w-full max-w-4xl h-[85vh] bg-[#212121] border border-[#2f2f2f] rounded-3xl flex flex-col overflow-hidden shadow-lg relative animate-none"
            >
              {/* Header terminal-bar */}
              <div className="bg-[#171717] px-6 py-4 border-b border-[#2f2f2f] flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#2f2f2f] border border-[#383838]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#2f2f2f] border border-[#383838]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#2f2f2f] border border-[#383838]" />
                  </div>
                  <span className="text-[11px] text-[#808080] font-mono pl-3 border-l border-[#2f2f2f]">
                    {lang === "bn" ? "কাস্টম ব্রডকাস্ট ডকুমেন্ট" : "Custom Broadcaster Document"}
                  </span>
                </div>
                <h3 className="text-xs font-semibold text-white select-none max-w-sm truncate">
                  {htmlModalTitle}
                </h3>
                <button
                  onClick={() => setHtmlModalContent(null)}
                  className="text-xs bg-[#2f2f2f] hover:bg-[#383838] hover:text-white text-gray-300 px-3.5 py-1.5 rounded-lg border border-[#383838] cursor-pointer font-semibold transition-colors"
                >
                  {lang === "bn" ? "বন্ধ করুন" : "Close Page"}
                </button>
              </div>

              {/* Secure HTML viewport with iframe fallback rendering */}
              <div className="flex-1 bg-white p-2 text-left">
                <iframe
                  title="Rendered Document Content"
                  srcDoc={`
                    <!DOCTYPE html>
                    <html>
                      <head>
                        <meta charset="utf-8">
                        <meta name="viewport" content="width=device-width, initial-scale=1">
                        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
                        <style>
                          body {
                            font-family: 'Inter', sans-serif;
                            color: #1f2937;
                            background-color: #f9fafb;
                            margin: 0;
                            padding: 24px;
                            line-height: 1.6;
                          }
                          img {
                            max-width: 100%;
                            height: auto;
                            border-radius: 12px;
                            box-shadow: 0 4px 12px rgba(0,0,0,0.06);
                          }
                          iframe {
                            max-width: 100%;
                            border-radius: 12px;
                          }
                          hr {
                            border: 0;
                            border-top: 1px solid #e5e7eb;
                            margin: 24px 0;
                          }
                          a {
                            color: #171717;
                            text-decoration: underline;
                          }
                        </style>
                      </head>
                      <body>
                        ${htmlModalContent}
                      </body>
                    </html>
                  `}
                  className="w-full h-full border-0 rounded-2xl bg-gray-50"
                  referrerPolicy="no-referrer"
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
