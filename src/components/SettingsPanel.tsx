import React, { useEffect, useState, FormEvent } from "react";
import { SupportedLanguage } from "../types";
import { translations } from "../locales";
import { motion, AnimatePresence } from "motion/react";
import {
  Key,
  Database,
  Bell,
  Save,
  CheckCircle,
  ShieldCheck,
  Loader2,
  Send,
  Megaphone,
  Globe,
  Code,
  Lock,
  Unlock,
  Sparkles,
  RefreshCw,
  User,
  LogIn,
  LogOut
} from "lucide-react";
import { db } from "../firebase";
import { collection, addDoc } from "firebase/firestore";

interface SettingsPanelProps {
  lang: SupportedLanguage;
  syncEnabled: boolean;
  setSyncEnabled: (val: boolean) => void;
  isUnlocked: boolean;
  setIsUnlocked: (val: boolean) => void;
  onKeysSaved?: () => void;
  currentUser?: any | null;
  onSignInWithGoogle?: () => void;
  onSignOut?: () => void;
  isOnline?: boolean;
}

export default function SettingsPanel({
  lang,
  syncEnabled,
  setSyncEnabled,
  isUnlocked,
  setIsUnlocked,
  onKeysSaved,
  currentUser,
  onSignInWithGoogle,
  onSignOut,
  isOnline = true
}: SettingsPanelProps) {
  const [keysStr, setKeysStr] = useState("");
  const [totalKeys, setTotalKeys] = useState(0);
  const [maskedKeys, setMaskedKeys] = useState<string[]>([]);
  const [savingKeys, setSavingKeys] = useState(false);
  const [keysSuccess, setKeysSuccess] = useState(false);
  const [loadingConfig, setLoadingConfig] = useState(true);

  // Passcode gating state
  const [typedPasscode, setTypedPasscode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  // Push notifications states
  const [notifState, setNotifState] = useState<"disabled" | "granted">("disabled");
  const [triggeringPush, setTriggeringPush] = useState(false);
  const [pushStatus, setPushStatus] = useState<string | null>(null);

  // Notification Broadcaster states
  const [broadTitle, setBroadTitle] = useState("");
  const [broadTitleBn, setBroadTitleBn] = useState("");
  const [broadBody, setBroadBody] = useState("");
  const [broadBodyBn, setBroadBodyBn] = useState("");
  const [actionType, setActionType] = useState<"chat" | "settings" | "creator" | "url" | "html">("chat");
  const [actionUrl, setActionUrl] = useState("");
  const [actionHtml, setActionHtml] = useState("");
  const [broadcasting, setBroadcasting] = useState(false);
  const [broadSuccess, setBroadSuccess] = useState<string | null>(null);
  const [broadError, setBroadError] = useState<string | null>(null);

  const t = translations[lang];

  // Dispatch live broad message
  const handleDispatchBroadcast = async (e: FormEvent) => {
    e.preventDefault();
    if (!broadTitle.trim() || !broadBody.trim()) {
      setBroadError(lang === "bn" ? "ইংরেজি শিরোনাম এবং বিবরণ টেক্সট পূরণ করা আবশ্যক!" : "English Title and Body texts are required!");
      return;
    }
    setBroadcasting(true);
    setBroadError(null);
    setBroadSuccess(null);

    const payload = {
      title: broadTitle,
      title_bn: broadTitleBn || broadTitle,
      body: broadBody,
      body_bn: broadBodyBn || broadBody,
      actionType,
      actionUrl: actionType === "url" ? actionUrl : "",
      actionHtml: actionType === "html" ? actionHtml : ""
    };

    try {
      const res = await fetch("/api/broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (res.ok && data.success) {
        if (syncEnabled) {
          try {
            await addDoc(collection(db, "broadcasts"), {
              ...payload,
              createdAt: Date.now()
            });
            console.log("[FCM Broadcaster] Synced to Firestore collection broadcasts successfully.");
          } catch (fErr) {
            console.warn("[FCM Broadcaster] Firestore broadcast sync offline, fallback triggers.", fErr);
          }
        }

        setBroadSuccess(lang === "bn" 
          ? "ব্রডকাস্ট নোটিফিকেশন সফলভাবে সমস্ত অ্যাক্টিভ ডিভাইস ও কনসোলে প্রেরণ করা হয়েছে! ✅" 
          : "Notification successfully dispatched to all active devices! ✅");
        
        // Clear forms
        setBroadTitle("");
        setBroadTitleBn("");
        setBroadBody("");
        setBroadBodyBn("");
        setActionType("chat");
        setActionUrl("");
        setActionHtml("");
        setTimeout(() => setBroadSuccess(null), 5550);
      } else {
        setBroadError(lang === "bn" ? "ব্রডকাস্ট নোটিফিকেশন পাঠাতে সার্ভার ব্যর্থ হয়েছে।" : "Broadcaster request failed on server.");
      }
    } catch (err) {
      setBroadError(lang === "bn" ? "নেটওয়ার্ক কানেক্টিভিটি ত্রুটি, রিট্রাই করুন।" : "Network connectivity error occurred.");
    } finally {
      setBroadcasting(false);
    }
  };

  // Verify code with backend
  const handleVerifyPasscode = async (e: FormEvent) => {
    e.preventDefault();
    if (!typedPasscode.trim()) return;
    setVerifying(true);
    setVerifyError(null);
    try {
      const res = await fetch("/api/verify-passcode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode: typedPasscode, target: "settings" })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setIsUnlocked(true);
        setVerifyError(null);
      } else {
        setVerifyError(data.error || (lang === "bn" ? "ভুল পাসওয়ার্ড! আপনার প্রবেশাধিকার বাতিল।" : "Invalid passcode! Access denied."));
      }
    } catch (err) {
      setVerifyError(lang === "bn" ? "যাচাইকরণ সার্ভার সংযোগহীন বা অফলাইনে রয়েছে।" : "Verification server offline.");
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    fetch("/api/config")
      .then((res) => res.json())
      .then((data) => {
        setKeysStr(data["Your gemini api"] || "");
        setTotalKeys(data.total_keys || 0);
        setMaskedKeys(data.masked_keys || []);
        setLoadingConfig(false);
      })
      .catch((err) => {
        console.error("Failed to load configs:", err);
        setLoadingConfig(false);
      });
  }, []);

  const handleSaveKeys = async () => {
    setSavingKeys(true);
    setKeysSuccess(false);
    try {
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keysStr })
      });
      if (res.ok) {
        setKeysSuccess(true);
        // Refresh values from proxy response
        const checkRes = await fetch("/api/config");
        const checkData = await checkRes.json();
        setTotalKeys(checkData.total_keys || 0);
        setMaskedKeys(checkData.masked_keys || []);
        if (onKeysSaved) onKeysSaved();
        setTimeout(() => setKeysSuccess(false), 4000);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSavingKeys(false);
    }
  };

  const requestNotifications = () => {
    if (typeof window === "undefined" || !("Notification" in window) || !window.Notification) {
      alert("This browser does not support desktop push notifications.");
      return;
    }
    window.Notification.requestPermission().then((permission) => {
      if (permission === "granted") {
        setNotifState("granted");
        setPushStatus(t.notif_enabled);
      }
    });
  };

  const simulatePushMessage = async () => {
    setTriggeringPush(true);
    setPushStatus(null);
    try {
      const res = await fetch("/api/push-notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "ShiPu Ai - Lume V3 Integration",
          body: lang === "bn" ? "আপনার সুরক্ষিত কৃত্রিম বুদ্ধিমত্তা লুপস সম্পূর্ণ সক্রিয় রয়েছে।" : "Your secure Lume neural pipeline is fully active on proxy.",
          userId: "Simulated_User_Sub_No_1"
        })
      });
      if (res.ok) {
        setPushStatus(t.notification_triggered);
        if (typeof window !== "undefined" && "Notification" in window && window.Notification && window.Notification.permission === "granted") {
          new window.Notification("ShiPu Ai (Lume V3)", {
            body: lang === "bn" ? "চিত্রণ ভট্টাচার্য আদি এবং লুমিটেক টিম কর্তৃক আপনার সুরক্ষিত লুপ সচল রয়েছে।" : "Securely protected by LumeTech privacy routers.",
            icon: "/assets/icons/fcm_logo.png"
          });
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setTriggeringPush(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      className="max-w-2xl mx-auto space-y-6 pb-12 text-[#ececec] font-sans px-2 select-none"
    >
      {!isUnlocked ? (
        /* VAULT LOCK VIEW */
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          className="max-w-md mx-auto bg-[#171717] rounded-3xl p-8 border border-[#2f2f2f] shadow-lg space-y-6 mt-12 relative text-left"
        >
          <div className="w-12 h-12 bg-[#212121] border border-[#2f2f2f] rounded-2xl flex items-center justify-center text-white mx-auto">
            <Lock className="w-5 h-5 flex-shrink-0" />
          </div>

          <div className="text-center space-y-1.5">
            <h2 id="settings_passcode_hdr" className="text-sm font-semibold text-white tracking-wide">
              {lang === "bn" ? "ডেভেলপার স্পেস সুরক্ষাবলয়" : "Developer Settings Lock"}
            </h2>
            <p className="text-xs text-[#808080] leading-relaxed">
              {lang === "bn" 
                ? "এই সেটিংস ও টিউনিং স্পেসে প্রবেশের জন্য ওয়ান-টাইম পাসকোড আবশ্যক।" 
                : "A secure one-time passcode is required to access developer settings."}
            </p>
          </div>

          <form onSubmit={handleVerifyPasscode} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-[10px] font-mono tracking-wider text-[#808080] uppercase block">
                {lang === "bn" ? "পাসকোড টাইপ করুন" : "Enter Passcode"}
              </label>
              <input
                type="password"
                placeholder="••••••••••••"
                value={typedPasscode}
                onChange={(e) => setTypedPasscode(e.target.value)}
                className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs font-mono text-center tracking-widest text-[#ececec] focus:outline-none focus:border-[#4f4f4f] transition-colors placeholder-[#4f4f4f]"
                id="settings_passcode_input"
                autoComplete="current-password"
              />
            </div>

            {verifyError && (
              <p className="text-xs text-rose-400 font-medium text-center bg-rose-950/20 border border-rose-900/30 p-2.5 rounded-xl">
                {verifyError}
              </p>
            )}

            <button
              type="submit"
              disabled={verifying}
              className="w-full py-3 bg-white hover:bg-[#ececec] text-black rounded-xl text-xs font-semibold uppercase tracking-wider cursor-pointer flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              id="settings_passcode_submit_btn"
            >
              {verifying ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-black" />
                  <span>{lang === "bn" ? "যাচাই করা হচ্ছে..." : "Verifying..."}</span>
                </>
              ) : (
                <span>{lang === "bn" ? "অনুমোদন নিশ্চিত করুন" : "Validate Access"}</span>
              )}
            </button>
          </form>

          <div className="border-t border-[#2f2f2f] pt-5 text-center">
            <p className="text-[10.5px] text-[#808080] leading-relaxed">
              {lang === "bn"
                ? "কোড পেতে চ্যাটের মাধ্যমে শিপু এআই কে বলুন: 'আমি সেটিংস পেইজের পাসওয়ার্ড চাচ্ছি'। এরপর সুরক্ষার জন্য আপনার ৭ ডিজিটের কোডটি প্রদান করুন।"
                : "To obtain a passcode, tell ShiPu Ai: 'I want settings passcode' in chat, and use your 7-digit security key to verify."}
            </p>
          </div>
        </motion.div>
      ) : (
        /* ACTIVE DEVELOPER PANEL CONTENT */
        <div className="space-y-6 text-left">
          {/* Unlocked Session Status Row */}
          <div className="bg-[#171717] border border-emerald-950/60 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md">
            <div className="flex items-center gap-3">
              <div className="bg-[#212121] p-2.5 rounded-xl text-emerald-500 border border-[#2f2f2f]">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="space-y-0.5">
                <span className="text-xs font-semibold text-emerald-400 block">
                  {lang === "bn" ? "আর্কিটেক্ট সেশন অনুমোদিত" : "Architect Session Authorized"}
                </span>
                <p className="text-[10.5px] text-[#808080] leading-relaxed">
                  {lang === "bn" 
                    ? "সরাসরি সিকিউর মেমোরি ইন্টিগ্রেশন সচল রয়েছে। ট্যাব বন্ধ বা রিলোড করলে সেশনটি স্বয়ংক্রিয়ভাবে লক হয়ে যাবে।" 
                    : "Secure state authenticated. Your keys and broadcast console are unlocked until page reload."}
                </p>
              </div>
            </div>
            <button
              onClick={() => setIsUnlocked(false)}
              className="text-xs px-3.5 py-1.5 rounded-xl bg-[#2f2f2f] hover:bg-[#383838] border border-[#383838] text-white font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5 flex-shrink-0"
              id="session_lock_btn_settings"
            >
              <Lock className="w-3 h-3" />
              <span>{lang === "bn" ? "লক করুন" : "Lock Session"}</span>
            </button>
          </div>

          {/* Encryption Banner */}
          <div className="bg-[#171717] border border-[#2f2f2f] rounded-2xl p-5 flex gap-4 shadow-sm">
            <div className="bg-[#212121] p-2.5 rounded-xl text-white flex-shrink-0 h-10 w-10 flex items-center justify-center border border-[#2f2f2f]">
              <Megaphone className="w-4 h-4 text-[#b4b4b4]" />
            </div>
            <div className="space-y-1">
              <h3 className="text-[11px] font-mono tracking-wider uppercase text-white font-semibold">{t.encryption_status}</h3>
              <p className="text-xs text-[#808080] leading-relaxed">{t.encryption_desc}</p>
            </div>
          </div>

          {/* API Keys Configuration Card */}
          <div className="bg-[#171717] rounded-2xl p-6 border border-[#2f2f2f] shadow-sm space-y-5">
            <div className="flex items-center justify-between border-b border-[#2f2f2f] pb-4">
              <h2 className="text-xs font-semibold text-white flex items-center gap-2">
                <Key className="w-4 h-4 text-[#b4b4b4]" />
                {t.keys_setup}
              </h2>
              <span className="text-[10px] font-mono bg-[#212121] border border-[#2f2f2f] text-[#ececec] px-2.5 py-1 rounded-md font-medium">
                {totalKeys} Active Nodes
              </span>
            </div>
            
            <p className="text-xs text-[#808080] leading-relaxed font-sans">{t.keys_description}</p>

            {loadingConfig ? (
              <div className="flex items-center justify-center p-6 text-[#808080] font-mono text-xs gap-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Loading configuration...</span>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#b4b4b4] font-mono tracking-wide flex items-center justify-between">
                    <span>{t.keys_input_label}</span>
                  </label>
                  <textarea
                    value={keysStr}
                    rows={3}
                    placeholder="YOUR_GEMINI_KEY_1; YOUR_GEMINI_KEY_2; YOUR_GEMINI_KEY_3"
                    onChange={(e) => setKeysStr(e.target.value)}
                    className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs font-mono text-[#ececec] focus:outline-none focus:border-[#4f4f4f] transition-colors placeholder-[#4f4f4f]"
                    id="keys_box_ref"
                  />
                </div>

                {maskedKeys.length > 0 && (
                  <div className="space-y-1.5 bg-[#212121]/55 p-3 rounded-xl border border-[#2f2f2f]">
                    <span className="text-[9px] text-[#808080] font-mono uppercase block tracking-wider font-semibold">Loaded Masked Array (Server Proxy Status)</span>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {maskedKeys.map((k, index) => (
                        <span key={index} className="text-[10px] font-mono bg-[#212121] border border-[#2f2f2f] text-white px-2 py-0.5 rounded-md">
                          key[{index}]: {k}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  <button
                    onClick={handleSaveKeys}
                    disabled={savingKeys}
                    className="flex items-center gap-2 bg-[#2f2f2f] hover:bg-[#383838] border border-[#383838] text-[#ececec] font-semibold text-xs px-4 py-2.5 rounded-xl cursor-pointer transition-colors shadow-sm"
                  >
                    {savingKeys ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5 text-[#b4b4b4]" />}
                    {t.save_keys}
                  </button>

                  <AnimatePresence>
                    {keysSuccess && (
                      <motion.div
                        initial={{ opacity: 0, x: 8 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 8 }}
                        className="flex items-center gap-1.5 text-xs text-emerald-400 font-medium"
                      >
                        <CheckCircle className="w-4 h-4" />
                        <span>{t.keys_saved}</span>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            )}
          </div>

          {/* Database Synchronization Card */}
          <div className="bg-[#171717] rounded-2xl p-6 border border-[#2f2f2f] shadow-sm space-y-4">
            <h2 className="text-xs font-semibold text-white flex items-center gap-2 border-b border-[#2f2f2f] pb-4">
              <Database className="w-4 h-4 text-[#b4b4b4]" />
              {t.database_sync}
            </h2>

            <div className="flex items-center justify-between bg-[#212121]/50 border border-[#2f2f2f] p-4 rounded-xl">
              <div className="space-y-1 max-w-[75%]">
                <span className="text-xs font-semibold text-white block">{t.db_toggle}</span>
                <span className="text-[11px] text-[#808080] leading-relaxed block">
                  {syncEnabled ? t.database_firebase : t.database_local_only}
                </span>
              </div>

              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncEnabled}
                  onChange={(e) => setSyncEnabled(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-[#2f2f2f] rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-[#808080] after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-white peer-checked:after:bg-[#171717]"></div>
              </label>
            </div>

            {/* Google Authentication Segment */}
            <div className="bg-[#212121]/20 border border-[#2f2f2f] rounded-xl p-4 space-y-3.5">
              <span className="text-[10px] font-mono tracking-wider text-[#808080] uppercase block">
                {lang === "bn" ? "গুগল ক্লাউড অ্যাকাউন্ট অথেনটিকেশন" : "Google Cloud Identity Integration"}
              </span>

              {currentUser && !currentUser.isAnonymous ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#212121]/45 p-3 rounded-xl border border-[#2f2f2f]/60">
                  <div className="flex items-center gap-3">
                    {currentUser.photoURL ? (
                      <img
                        src={currentUser.photoURL}
                        alt={currentUser.displayName || "User"}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full border border-[#2f2f2f] flex-shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-[#212121] border border-[#2f2f2f] flex items-center justify-center flex-shrink-0 text-[#ececec]">
                        <User className="w-5 h-5" />
                      </div>
                    )}
                    <div className="leading-snug">
                      <span className="text-xs font-semibold text-white block">
                        {currentUser.displayName}
                      </span>
                      <span className="text-[11px] text-[#808080] block">
                        {currentUser.email}
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={onSignOut}
                    className="flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-rose-400 bg-rose-950/20 hover:bg-rose-950/35 border border-rose-900/35 rounded-xl cursor-pointer transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{t.google_signout}</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3 text-left">
                  <p className="text-xs text-[#808080] leading-relaxed font-sans">
                    {lang === "bn" 
                      ? "আপনার চ্যাট হিস্ট্রি এবং এপিআই কী-সমূহ সুরক্ষিত গুগলের ক্লাউড ডাটাবেজে ব্যাকআপ ও সিঙ্ক করতে গুগল অ্যাকাউন্ট দিয়ে লগইন করুন।" 
                      : "Sign in with your Google account to back up and sync your private sessions, keys, and chats across all of your active devices."}
                  </p>
                  <button
                    onClick={onSignInWithGoogle}
                    disabled={!isOnline}
                    className="flex items-center justify-center gap-2.5 bg-white hover:bg-[#ececec] text-black font-semibold text-xs px-4 py-3 rounded-xl transition-all shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <LogIn className="w-4 h-4 text-black" />
                    <span>{t.google_signin}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Firebase Push Notifications Simulation */}
          <div className="bg-[#171717] rounded-2xl p-6 border border-[#2f2f2f] shadow-sm space-y-4">
            <h2 className="text-xs font-semibold text-white flex items-center gap-2 border-b border-[#2f2f2f] pb-4">
              <Bell className="w-4 h-4 text-[#b4b4b4]" />
              {t.notification_title}
            </h2>
            <p className="text-xs text-[#808080] leading-relaxed">{t.notification_desc}</p>

            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#212121] border border-[#2f2f2f] p-4 rounded-xl">
                <span className="text-[10px] text-[#ececec] font-mono uppercase tracking-wider block font-semibold">FCM Device Registration</span>
                <button
                  onClick={requestNotifications}
                  className="px-4 py-2 font-semibold text-xs bg-[#2f2f2f] hover:bg-[#383838] border border-[#383838] text-white rounded-lg transition-colors cursor-pointer text-center"
                >
                  {t.notification_btn}
                </button>
              </div>

              <div className="bg-[#212121] border border-[#2f2f2f] p-4 rounded-xl space-y-3">
                <h3 className="text-xs text-white font-semibold">{t.simulate_push_heading}</h3>
                <p className="text-[10px] text-[#808080] leading-relaxed">{t.simulate_push_desc}</p>
                <button
                  onClick={simulatePushMessage}
                  disabled={triggeringPush}
                  className="flex items-center justify-center gap-2 w-full bg-white hover:bg-[#ececec] text-black font-semibold text-xs px-4 py-2.5 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                >
                  {triggeringPush ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                  {t.trigger_notification}
                </button>
              </div>

              {pushStatus && (
                <div className="text-xs text-emerald-400 bg-emerald-950/20 border border-emerald-900/30 p-2.5 px-3.5 rounded-xl font-mono">
                  ★ {pushStatus}
                </div>
              )}
            </div>
          </div>

          {/* FCM Notification Broadcaster Console */}
          <div className="bg-[#171717] rounded-2xl p-6 border border-[#2f2f2f] shadow-sm space-y-4">
            <h2 className="text-xs font-semibold text-white flex items-center gap-2 border-b border-[#2f2f2f] pb-4">
              <Megaphone className="w-4 h-4 text-[#b4b4b4]" />
              <span>{lang === "bn" ? "📣 ব্রডকাস্ট নোটিফিকেশন সেন্টার" : "📣 Notification Broadcast Hub"}</span>
            </h2>
            <p className="text-xs text-[#808080] leading-relaxed font-sans">
              {lang === "bn" 
                ? "এখান থেকে আপনি আপনার ওয়েবসাইটের সমস্ত অ্যাক্টিভ গ্রাহক ও ডেভেলপারদের ফোনে সংগ্রহে রাখা সমস্ত ব্রডকাস্ট নোটিফিকেশন পাঠাতে পারবেন।" 
                : "Compose and dispatch live push notifications to all authenticated device terminals instantly."}
            </p>

            <form onSubmit={handleDispatchBroadcast} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] text-[#b4b4b4] font-medium block">
                    {lang === "bn" ? "শিরোনাম (English Title)" : "Notification Title (English)"}
                  </label>
                  <input
                    type="text"
                    value={broadTitle}
                    onChange={(e) => setBroadTitle(e.target.value)}
                    placeholder="system: Lume V3 Updated"
                    className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs text-[#ececec] focus:outline-none focus:border-[#4f4f4f] font-sans"
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] text-[#b4b4b4] font-medium block">
                    {lang === "bn" ? "শিরোনাম (বাংলা)" : "Notification Title (Bengali)"}
                  </label>
                  <input
                    type="text"
                    value={broadTitleBn}
                    onChange={(e) => setBroadTitleBn(e.target.value)}
                    placeholder="সিস্টেম: লুমি ভি৩ আপডেট সম্পন্ন"
                    className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs text-[#ececec] focus:outline-none focus:border-[#4f4f4f] font-sans"
                    autoComplete="off"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] text-[#b4b4b4] font-medium block">
                    {lang === "bn" ? "বিবরণ (English Body)" : "Notification Body (English)"}
                  </label>
                  <textarea
                    value={broadBody}
                    onChange={(e) => setBroadBody(e.target.value)}
                    rows={2}
                    placeholder="Our backend router has finalized secure parameter updates for optimized speeds..."
                    className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs text-[#ececec] focus:outline-none focus:border-[#4f4f4f] font-sans"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] text-[#b4b4b4] font-medium block">
                    {lang === "bn" ? "বিবরণ (বাংলা)" : "Notification Body (Bengali)"}
                  </label>
                  <textarea
                    value={broadBodyBn}
                    onChange={(e) => setBroadBodyBn(e.target.value)}
                    rows={2}
                    placeholder="আপনার এআই চ্যানেলগুলোর কার্যক্রম গতি বৃদ্ধি করতে প্রক্সি রি-রুট করা হয়েছে..."
                    className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs text-[#ececec] focus:outline-none focus:border-[#4f4f4f] font-sans"
                  />
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <label className="text-xs text-white font-semibold flex items-center gap-1.5">
                  <span>🎯 {lang === "bn" ? "ক্লিক অ্যাকশন টার্গেট (গন্তব্য)" : "Click Action Target"}</span>
                </label>
                <select
                  value={actionType}
                  onChange={(e) => setActionType(e.target.value as any)}
                  className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs text-[#b4b4b4] focus:outline-none focus:border-[#4f4f4f] font-sans cursor-pointer font-medium"
                >
                  <option value="chat">{lang === "bn" ? "চ্যাট হোমপেইজ সরাসরি লোড করুন (Chat Interface)" : "Load Chat Interface (Homepage)"}</option>
                  <option value="settings">{lang === "bn" ? "সেটিংস ও টিউনিং প্যানেল (Developer Settings)" : "Load Developer Settings Panel"}</option>
                  <option value="creator">{lang === "bn" ? "নির্মাতা পোর্টাল পেজ (Creator Portal)" : "Load Creator Workspace Portal"}</option>
                  <option value="url">{lang === "bn" ? "বাহ্যিক ওয়েব লিংক খুলুন (Open Custom Web URL Link)" : "Open External Web hyperlink Link"}</option>
                  <option value="html">{lang === "bn" ? "কাস্টম HTML কোড রেন্ডার করুন (Compile & Render Raw HTML)" : "Compile & Render Raw HTML Document"}</option>
                </select>
              </div>

              <AnimatePresence mode="wait">
                {actionType === "url" && (
                  <motion.div
                    key="action_url_field"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="space-y-1 pt-1 overflow-hidden"
                  >
                    <label className="text-xs text-white font-mono tracking-wider flex items-center gap-1">
                      <Globe className="w-3.5 h-3.5 text-[#808080]" />
                      <span>{lang === "bn" ? "ওয়েব ইউআরএল লিংক" : "Web Target Destination URL"}</span>
                    </label>
                    <input
                      type="text"
                      value={actionUrl}
                      onChange={(e) => setActionUrl(e.target.value)}
                      placeholder="https://example.com/system-pulse"
                      className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs font-mono text-[#ececec] focus:outline-none focus:border-[#4f4f4f]"
                    />
                  </motion.div>
                )}

                {actionType === "html" && (
                  <motion.div
                    key="action_html_field"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="space-y-1.5 pt-1 overflow-hidden"
                  >
                    <label className="text-xs text-white font-mono tracking-wider flex items-center gap-1">
                      <Code className="w-3.5 h-3.5 text-[#808080]" />
                      <span>{lang === "bn" ? "কাস্টম এইচটিএমএল কোড" : "Raw Custom Renderable HTML Document Code"}</span>
                    </label>
                    <textarea
                      value={actionHtml}
                      onChange={(e) => setActionHtml(e.target.value)}
                      rows={6}
                      placeholder="<div style='text-align:center; padding: 20px;'><h1 style='color:#ececec;'>Lume V3 Release Note</h1><p>Check out our latest update with embedded components.</p></div>"
                      className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3.5 text-xs font-mono text-[#ececec] focus:outline-none focus:border-[#4f4f4f]"
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              {broadError && (
                <div className="p-3 text-xs text-rose-400 bg-rose-950/20 border border-rose-900/35 rounded-xl font-medium">
                  ⚠️ {broadError}
                </div>
              )}

              {broadSuccess && (
                <div className="p-3 text-xs text-emerald-400 bg-emerald-950/20 border border-emerald-900/35 rounded-xl leading-relaxed font-medium">
                  {broadSuccess}
                </div>
              )}

              <button
                type="submit"
                disabled={broadcasting}
                className="flex items-center justify-center gap-2 w-full bg-white hover:bg-[#ececec] text-black font-semibold text-xs py-3.5 rounded-xl transition-colors cursor-pointer disabled:opacity-50 uppercase tracking-wider"
              >
                {broadcasting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-black" />
                    <span>{lang === "bn" ? "ব্রডকাস্ট প্রেরণ করা হচ্ছে..." : "BROADCAST DISPATCHING..."}</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5 text-black" />
                    <span>{lang === "bn" ? "ডিসপ্যাচ ব্রডকাস্ট নোটিফিকেশন" : "DISPATCH BROADCAST NOTIFICATION"}</span>
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </motion.div>
  );
}
