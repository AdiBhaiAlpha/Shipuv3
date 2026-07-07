/**
 * ShiPu Ai (শিপু এআই) - Firebase Cloud Database Management
 * Powered by LumeTech Co. Ltd. Designed by Chitron Bhattacharjee Adi.
 *
 * Implements completely isolated user environments and secure storage schemas.
 * Adheres strictly to Firebase skill integration procedures.
 */

import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { 
  initializeFirestore, 
  persistentLocalCache, 
  persistentMultipleTabManager,
  doc, 
  getDoc, 
  setDoc, 
  deleteDoc, 
  getDocs, 
  collection, 
  query, 
  orderBy, 
  where, 
  onSnapshot,
  getDocFromServer
} from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";

// Initialize Firebase App gracefully
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Initialize Firestore with robust Multi-Tab Offline Persistence enabled
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager()
  })
}, firebaseConfig.firestoreDatabaseId);

export const auth = getAuth(app);

// ------------------------------------------------------------------
// ERROR HANDLING FRAMEWORK
// ------------------------------------------------------------------
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid || null,
      email: auth.currentUser?.email || null,
      emailVerified: auth.currentUser?.emailVerified || null,
      isAnonymous: auth.currentUser?.isAnonymous || null,
    },
    operationType,
    path
  };
  console.error("Firestore Exception Catch:", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Test connectivity to Firestore on boot
export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
    console.log("[Lume DB Engine] Cloud Connection status: ONLINE");
    return true;
  } catch (error) {
    console.warn("[Lume DB Engine] Cloud Sync is offline or unauthorized. Operating in secured local cache.", error);
    return false;
  }
}

// ------------------------------------------------------------------
// AUTOMATIC USER PROFILE INGESTION
// ------------------------------------------------------------------
export async function createUserProfile(user: any): Promise<void> {
  if (!user || user.isAnonymous) return;
  const path = `users/${user.uid}`;
  try {
    const userRef = doc(db, "users", user.uid);
    const profileRef = doc(db, "users", user.uid, "profile", "main");
    
    // Check if user document already exists
    const userDoc = await getDoc(userRef);
    const existingData = userDoc.exists() ? userDoc.data() : null;
    
    const profileData = {
      uid: user.uid,
      displayName: user.displayName || "Unknown User",
      email: user.email || "",
      photoURL: user.photoURL || "",
      createdAt: existingData?.createdAt || new Date(),
      lastLogin: new Date(),
      provider: user.providerId || user.providerData?.[0]?.providerId || "google.com"
    };

    // Store profile both under the main user document and a profile/main sub-path to support both rule styles
    await setDoc(userRef, profileData, { merge: true });
    await setDoc(profileRef, profileData, { merge: true });
    console.log("[Lume Auth Engine] Isolated User Profile created/synced for UID:", user.uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ------------------------------------------------------------------
// ISOLATED DATA SYNC ACTIONS
// ------------------------------------------------------------------

// Save / Backup Chat Session
export async function backupChatSession(
  chatId: string, 
  title: string, 
  userId: string,
  model: string = "Lume V3 Core",
  pinned: boolean = false,
  archived: boolean = false,
  createdAt?: number
): Promise<void> {
  const path = `users/${userId}/chats/${chatId}`;
  try {
    const chatDocRef = doc(db, "users", userId, "chats", chatId);
    const existing = await getDoc(chatDocRef);
    const existingData = existing.exists() ? existing.data() : null;
    
    await setDoc(chatDocRef, {
      chatId,
      title,
      userId,
      model,
      pinned,
      archived,
      createdAt: existingData?.createdAt || (createdAt ? new Date(createdAt) : new Date()),
      updatedAt: new Date()
    }, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// Delete Chat Session & messages
export async function deleteBackupChatSession(chatId: string, userId: string): Promise<void> {
  const chatPath = `users/${userId}/chats/${chatId}`;
  try {
    // Delete messages subcollection
    const msgCol = collection(db, "users", userId, "chats", chatId, "messages");
    const snapshot = await getDocs(msgCol);
    for (const d of snapshot.docs) {
      await deleteDoc(doc(db, "users", userId, "chats", chatId, "messages", d.id));
    }
    
    // Delete parent chat
    await deleteDoc(doc(db, "users", userId, "chats", chatId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, chatPath);
  }
}

// Backup Message
export async function backupMessage(
  chatId: string, 
  messageId: string, 
  text: string, 
  sender: 'user' | 'bot', 
  userId: string,
  createdAtTime?: number
): Promise<void> {
  const path = `users/${userId}/chats/${chatId}/messages/${messageId}`;
  try {
    const msgDocRef = doc(db, "users", userId, "chats", chatId, "messages", messageId);
    
    await setDoc(msgDocRef, {
      id: messageId,
      sender,
      text,
      createdAt: createdAtTime || Date.now(),
      role: sender === "user" ? "user" : "assistant",
      content: text,
      timestamp: createdAtTime ? new Date(createdAtTime) : new Date(),
      attachments: []
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// Load Chat Sessions back from Server
export async function loadCloudChatSessions(userId: string): Promise<any[]> {
  const path = `users/${userId}/chats`;
  try {
    const q = query(collection(db, "users", userId, "chats"), orderBy("updatedAt", "desc"));
    const qSnap = await getDocs(q);
    const results: any[] = [];
    qSnap.forEach((docSnap) => {
      const data = docSnap.data();
      results.push({
        chatId: data.chatId,
        title: data.title,
        model: data.model || "Lume V3 Core",
        pinned: data.pinned || false,
        archived: data.archived || false,
        createdAt: data.createdAt?.seconds ? data.createdAt.seconds * 1000 : (typeof data.createdAt === 'number' ? data.createdAt : Date.now()),
        updatedAt: data.updatedAt?.seconds ? data.updatedAt.seconds * 1000 : (typeof data.updatedAt === 'number' ? data.updatedAt : Date.now()),
      });
    });
    return results;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

// Load messages for specific session
export async function loadCloudMessages(chatId: string, userId: string): Promise<any[]> {
  const path = `users/${userId}/chats/${chatId}/messages`;
  try {
    const qSnap = await getDocs(collection(db, "users", userId, "chats", chatId, "messages"));
    const msgs: any[] = [];
    qSnap.forEach((docSnap) => {
      const data = docSnap.data();
      msgs.push({
        id: docSnap.id,
        text: data.text || data.content || "",
        sender: data.sender || (data.role === "user" ? "user" : "bot"),
        createdAt: data.createdAt || (data.timestamp?.seconds ? data.timestamp.seconds * 1000 : Date.now()),
      });
    });
    // Sort chronologically
    return msgs.sort((a, b) => a.createdAt - b.createdAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

// ------------------------------------------------------------------
// AUTOMATIC DATA MIGRATION FROM SHARED SPACES TO PRIVATE WORKSPACES
// ------------------------------------------------------------------
export async function migrateOldChats(userId: string): Promise<number> {
  try {
    const oldChatsQuery = query(collection(db, "chats"), where("userId", "==", userId));
    const oldChatsSnap = await getDocs(oldChatsQuery);
    
    let count = 0;
    if (oldChatsSnap.empty) {
      console.log("[Migration Engine] No legacy chats found to migrate for user:", userId);
      return 0;
    }

    console.log(`[Migration Engine] Migrating ${oldChatsSnap.size} chats for user ${userId}...`);

    for (const chatDoc of oldChatsSnap.docs) {
      const chatData = chatDoc.data();
      const chatId = chatDoc.id;

      // Copy chat head details to user isolated subcollection
      const newChatRef = doc(db, "users", userId, "chats", chatId);
      await setDoc(newChatRef, {
        chatId,
        title: chatData.title,
        userId,
        model: chatData.model || "Lume V3 Core",
        pinned: chatData.pinned || false,
        archived: chatData.archived || false,
        createdAt: chatData.createdAt || new Date(),
        updatedAt: chatData.updatedAt || new Date()
      }, { merge: true });

      // Pull and copy corresponding messages
      const oldMessagesRef = collection(db, "chats", chatId, "messages");
      const oldMessagesSnap = await getDocs(oldMessagesRef);
      
      for (const msgDoc of oldMessagesSnap.docs) {
        const msgData = msgDoc.data();
        const messageId = msgDoc.id;

        const newMsgRef = doc(db, "users", userId, "chats", chatId, "messages", messageId);
        await setDoc(newMsgRef, {
          id: messageId,
          sender: msgData.sender,
          text: msgData.text,
          createdAt: msgData.createdAt ? (msgData.createdAt.seconds ? msgData.createdAt.seconds * 1000 : msgData.createdAt) : Date.now(),
          role: msgData.sender === "user" ? "user" : "assistant",
          content: msgData.text,
          timestamp: msgData.createdAt || new Date(),
          attachments: []
        });

        // Safe cleanup: delete legacy message document
        await deleteDoc(msgDoc.ref);
      }

      // Safe cleanup: delete legacy chat head document
      await deleteDoc(chatDoc.ref);
      count++;
    }

    console.log(`[Migration Engine] Migrated successfully. Total chats moved: ${count}`);
    return count;
  } catch (error) {
    console.error("[Migration Engine] Critical failure migrating chats:", error);
    return 0;
  }
}

export { app };
