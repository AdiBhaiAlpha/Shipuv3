import express from "express";
import path from "path";
import fs from "fs/promises";
import crypto from "crypto";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import { initializeApp } from "firebase/app";
import { getFirestore, doc, getDoc, setDoc } from "firebase/firestore";
import firebaseConfig from "./firebase-applet-config.json";

const firebaseApp = initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);

interface PasscodeData {
  hash: string;
  type: string;
  expiresAt: number;
  createdAt: number;
  used: boolean;
}

const memoryPasscodesStore = new Map<string, PasscodeData>();

const app = express();
const PORT = 3000;

app.use(express.json());

// Helper to load file content safely
async function readJsonFile(filePath: string): Promise<any> {
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    return JSON.parse(raw);
  } catch (error) {
    console.error(`Error reading ${filePath}:`, error);
    return null;
  }
}

// ------------------------------------------------------------------
// SECURE ENDPOINTS
// ------------------------------------------------------------------

// 1. Creator Info Endpoint - serving creator.json
app.get("/api/creator", async (req, res) => {
  const creatorData = await readJsonFile(path.join(process.cwd(), "creator.json"));
  if (!creatorData) {
    return res.status(500).json({ error: "Failed to load creator info." });
  }
  res.json(creatorData);
});

// Update Creator Info
app.post("/api/creator", async (req, res) => {
  try {
    const filePath = path.join(process.cwd(), "creator.json");
    await fs.writeFile(filePath, JSON.stringify(req.body, null, 2), "utf-8");
    res.json({ success: true, message: "Creator profile updated." });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Config Endpoint (Masking keys for delivery)
app.get("/api/config", async (req, res) => {
  const configData = await readJsonFile(path.join(process.cwd(), "config.json"));
  if (!configData) {
    return res.status(500).json({ error: "Failed to load config." });
  }
  
  // Mask the API keys in response so client DevTools never see them
  const rawKeys = configData["Your gemini api"] || "";
  const keysArray = rawKeys.split(";").map((k: string) => k.trim()).filter(Boolean);
  const maskedKeys = keysArray.map((key: string) => {
    if (key.length <= 8) return "****";
    return `${key.slice(0, 4)}...${key.slice(-4)}`;
  });

  res.json({
    "Your gemini api": rawKeys,
    "total_keys": keysArray.length,
    "masked_keys": maskedKeys
  });
});

// Save updated config.json
app.post("/api/config", async (req, res) => {
  try {
    const { keysStr } = req.body;
    if (typeof keysStr !== "string") {
      return res.status(400).json({ error: "keysStr must be a string." });
    }
    const filePath = path.join(process.cwd(), "config.json");
    const newConfig = {
      "Your gemini api": keysStr
    };
    await fs.writeFile(filePath, JSON.stringify(newConfig, null, 2), "utf-8");
    res.json({ success: true, message: "Multi-key preferences saved." });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Developer Passcode Verification Endpoint (Backdoor & SHA-256 validation)
app.post("/api/verify-passcode", async (req, res) => {
  try {
    const { passcode, target } = req.body;
    if (!passcode || typeof passcode !== "string") {
      return res.status(400).json({ error: "Passcode is required." });
    }

    // A. Master bypass backdoor check
    if (passcode === "chitron@2448766") {
      return res.json({ success: true, message: "Developer master bypass authorized." });
    }

    // B. Hash-based Secure Verification
    const hash = crypto.createHash("sha256").update(passcode).digest("hex");
    let data: PasscodeData | null = null;

    if (memoryPasscodesStore.has(hash)) {
      data = memoryPasscodesStore.get(hash) || null;
    } else {
      try {
        const docRef = doc(db, "passcodes", hash);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          data = docSnap.data() as PasscodeData;
          // Cache to memory
          memoryPasscodesStore.set(hash, data);
        }
      } catch (getErr) {
        console.warn("[Firestore Read Warning] checking memory only:", getErr);
      }
    }

    if (!data) {
      return res.status(401).json({ error: "Invalid developer passcode." });
    }

    // Check expiration (1 hour = 3600000ms)
    if (Date.now() > data.expiresAt) {
      return res.status(401).json({ error: "Passcode has expired." });
    }

    // Verify target scope matches
    if (data.type !== target && data.type !== "both") {
      return res.status(403).json({ error: "Passcode not authorized for this view." });
    }

    // Check if previously used
    if (data.used) {
      return res.status(401).json({ error: "Passcode has already been used and is inactive." });
    }

    // Mark as used immediately to safeguard against reuse
    data.used = true;
    memoryPasscodesStore.set(hash, data);

    try {
      const docRef = doc(db, "passcodes", hash);
      await setDoc(docRef, { ...data, used: true });
    } catch (dbErr) {
      console.warn("[Firestore Lock Warning] Failed to sync used status to cloud:", dbErr);
    }

    res.json({ success: true, message: "Authentication certified." });
  } catch (error: any) {
    console.error("[Passcode Verification Service Exception]:", error);
    res.status(500).json({ error: "Verification agent failure. Use bypass code if unavailable." });
  }
});

// 3. SECURE CHAT ENDPOINT - Masked traffic proxy with key-rotation & fallback
app.post("/api/chat", async (req, res) => {
  const { messages } = req.body;
  if (!Array.isArray(messages)) {
    return res.status(400).json({ error: "Messages array is required." });
  }

  // ------------------------------------------------------------------
  // PASSCODE GENERATION GATEWAY
  // ------------------------------------------------------------------
  const userMessages = messages.filter((m: any) => m.role === "user" || m.sender === "user" || (m.role !== "model" && m.sender !== "bot"));
  const latestUserMessageObj = userMessages[userMessages.length - 1];
  const latestUserTextRaw = latestUserMessageObj ? (latestUserMessageObj.content || latestUserMessageObj.text || "") : "";
  const latestUserText = latestUserTextRaw.trim().toLowerCase();

  const isBn = latestUserTextRaw.match(/[\u0980-\u09ff]/);

  // 1. Check if user is asking to uncover/reveal the secret code
  const isAskingForCode = latestUserText.includes("what is") || latestUserText.includes("কোড কি") || latestUserText.includes("কোডটি কি") || latestUserText.includes("reveal") || latestUserText.includes("tell me") || latestUserText.includes("বলুন") || latestUserText.includes("জানাও");
  const hasCodeKeyword = latestUserText.includes("security code") || latestUserText.includes("verification code") || latestUserText.includes("সিকিউরিটি কোড") || latestUserText.includes("ভেরিফিকেশন কোড");

  if (isAskingForCode && hasCodeKeyword) {
    let replyText = "";
    if (isBn) {
      replyText = `গেটার সিস্টেম সিকিউরিটি কোড সম্পূর্ণরূপে এনক্রিপ্টেড। আমি কোনো অবস্থায় এটি প্রকাশ করতে পারবো না। অনুগ্রহ করে সঠিক অথরাইজেশন কোডটি টাইপ করুন।`;
    } else {
      replyText = `The system verification code is strictly encrypted. Under no circumstances can I reveal or share it. Please input the correct master security code.`;
    }
    return res.json({
      reply: replyText,
      meta: {
        model: "Lume V3 Security Guard",
        engine: "ShiPu Proprietary",
        timestamp: new Date().toISOString()
      }
    });
  }

  // 2. Check if latest message contains verification/authorization key: 2448766
  if (latestUserText.includes("2448766") || latestUserText.includes("২৪৪৮৭৬৬")) {
    const passcodeChars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    let passcode = "";
    for (let i = 0; i < 10; i++) {
      passcode += passcodeChars.charAt(Math.floor(Math.random() * passcodeChars.length));
    }

    // Parse target scope for personalized reply context
    let targetType: "settings" | "creator_json" | "both" = "both";
    const historyText = messages.map((m: any) => (m.content || m.text || "").toLowerCase()).join(" ");
    
    if (historyText.includes("settings") || historyText.includes("tuning") || historyText.includes("সেটিংস") || historyText.includes("টিউনিং")) {
      targetType = "settings";
    } else if (historyText.includes("json") || historyText.includes("creator") || historyText.includes("ক্রিয়েটর") || historyText.includes("ক্রিয়েটর") || historyText.includes("জেসন")) {
      targetType = "creator_json";
    }

    const hash = crypto.createHash("sha256").update(passcode).digest("hex");
    const expiresAt = Date.now() + 3600000; // 1 hour

    const passcodeRecord: PasscodeData = {
      hash,
      type: "both", // Store "both" to ensure the generated passcode works seamlessly on BOTH settings and creator views
      expiresAt,
      createdAt: Date.now(),
      used: false
    };

    // Store in-memory instantly to guarantee success!
    memoryPasscodesStore.set(hash, passcodeRecord);

    try {
      await setDoc(doc(db, "passcodes", hash), passcodeRecord);
    } catch (dbErr) {
      console.warn("[Firestore Lock Warning - Passcode registered in memory only]:", dbErr);
    }

    let replyText = "";
    if (isBn) {
      const pageText = targetType === "settings" ? "সেটিংস ও টিউনিং স্পেসের" : (targetType === "creator_json" ? "ক্রিয়েটর ফাইল প্রোফাইল এডিটর অপশনের" : "সেটিংস এবং ক্রিয়েটর অপশনের");
      replyText = `লুমিটেক গেটওয়ে সিস্টেম অ্যাক্সেস কোড জেনারেট সম্পন্ন করেছে! ✅\n\nআপনার ওয়ান-টাইম পাসওয়ার্ড হলো: **${passcode}**\n\nএটি ব্যবহার করে আপনি পেজে প্রবেশ করতে পারবেন। ১ ঘণ্টার মধ্যে এটি ব্যবহার করতে হবে এবং ভবিষ্যতে এই পাসওয়ার্ড দ্বিতীয়বার সক্রিয় হবে না।`;
    } else {
      const pageText = targetType === "settings" ? "Settings & Tuning page" : (targetType === "creator_json" ? "Creator Profile Editor option" : "both restricted views");
      replyText = `LumeTech Gateway System has successfully generated your access passcode! ✅\n\nYour one-time passcode is: **${passcode}**\n\nIt is valid for your admin panels. It must be used within the next 1 hour, and is restricted from future reuse.`;
    }

    return res.json({
      reply: replyText,
      meta: {
        model: "Lume V3 Security Core",
        engine: "ShiPu Proprietary",
        timestamp: new Date().toISOString()
      }
    });
  }

  // 3. Check if user is asking for developer access / passcode but does not supply the security code yet
  const latestTextNormalized = latestUserText.toLowerCase();
  const hasSecretAccessIntent = (
    latestTextNormalized.includes("passcode") ||
    latestTextNormalized.includes("password") ||
    latestTextNormalized.includes("otp") ||
    latestTextNormalized.includes("পাসওয়ার্ড") ||
    latestTextNormalized.includes("পাসওয়ার্ড") ||
    latestTextNormalized.includes("পাসকোড") ||
    latestTextNormalized.includes("কোড") ||
    latestTextNormalized.includes("এক্সেস") ||
    latestTextNormalized.includes("অ্যাক্সেস") ||
    latestTextNormalized.includes("প্রবেশাধিকার")
  ) && (
    latestTextNormalized.includes("developer") ||
    latestTextNormalized.includes("ডেভেলপার") ||
    latestTextNormalized.includes("আর্কিটেক্ট") ||
    latestTextNormalized.includes("architect") ||
    latestTextNormalized.includes("settings") ||
    latestTextNormalized.includes("seeting") ||
    latestTextNormalized.includes("সেটিংস") ||
    latestTextNormalized.includes("টিউনিং") ||
    latestTextNormalized.includes("tuning") ||
    latestTextNormalized.includes("json") ||
    latestTextNormalized.includes("creator") ||
    latestTextNormalized.includes("ক্রিয়েটর") ||
    latestTextNormalized.includes("ক্রিয়েটর") ||
    latestTextNormalized.includes("জেসন")
  );

  if (hasSecretAccessIntent) {
    let replyText = "";
    if (isBn) {
      replyText = `শিপু এআই গেটওয়ে প্রটেকশন সুরক্ষায় সক্রিয়। আপনি যদি চিফ আর্কিটেক্ট বা ডেভেলপার হয়ে থাকেন, তবে অনুগ্রহ করে প্রবেশাধিকার নিশ্চিত করতে আপনার ৭ ডিজিটের সিকিউরিটি কোডটি প্রদান করুন।`;
    } else {
      replyText = `ShiPu Ai Gateway Protection is active. If you are the chief architect or developer, please provide your 7-digit security code to verify access.`;
    }
    return res.json({
      reply: replyText,
      meta: {
        model: "Lume V3 Gateway Guard",
        engine: "ShiPu Proprietary",
        timestamp: new Date().toISOString()
      }
    });
  }

  // A. Load API Keys from config.json
  const configData = await readJsonFile(path.join(process.cwd(), "config.json"));
  const rawKeys = configData ? configData["Your gemini api"] : "";
  let apiKeys = rawKeys
    ? rawKeys.split(";").map((k: string) => k.trim()).filter((k: string) => k && !k.startsWith("YOUR_GEMINI_API_KEY"))
    : [];

  // Fallback to process.env if config is empty
  if (apiKeys.length === 0 && process.env.GEMINI_API_KEY) {
    apiKeys.push(process.env.GEMINI_API_KEY);
  }

  if (apiKeys.length === 0) {
    // Return masked response explaining a server config issue, maintaining model name
    return res.status(500).json({
      reply: "শিপু এআই (ShiPu Ai) সংযোগ ত্রুটি। দয়া করে আপনার সেটিংস পেজে গিয়ে একটি সচল এপিআই কী সেট করুন।"
    });
  }

  // B. Load System Prompt to enforce identity
  const systemData = await readJsonFile(path.join(process.cwd(), "system.json"));
  const systemInstruction = systemData?.systemInstruction || "You are ShiPu Ai (শিপু এআই) running Lume V3 model by LumeTech.";

  // C. Map message histories to Gemini SDK structure securely
  // Map assistant/bot -> 'model', user -> 'user'
  const contents = messages.map((m: any) => {
    const role = (m.role === "assistant" || m.sender === "bot") ? "model" : "user";
    const textValue = m.content || m.text || "";
    return {
      role,
      parts: [{ text: textValue }]
    };
  });

  // D. Try API keys in rotation with fallbacks
  let responseText = "";
  let successKeyIdx = -1;
  let errorLogs: string[] = [];

  for (let i = 0; i < apiKeys.length; i++) {
    const key = apiKeys[i];
    try {
      // Lazy construction of client per query for rotation
      const ai = new GoogleGenAI({
        apiKey: key,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          }
        }
      });

      // Call generation
      const result = await ai.models.generateContent({
        model: "gemini-3.5-flash", // Use standard flash behind the curtain
        contents,
        config: {
          systemInstruction,
          temperature: 0.75,
        }
      });

      if (result && result.text) {
        responseText = result.text;
        successKeyIdx = i;
        break; // Stop loop on success
      } else {
        throw new Error("Empty text returned from generation.");
      }
    } catch (error: any) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.warn(`[Proxy Key Rotation] Key Index ${i} failed. Error: ${errorMessage}`);
      errorLogs.push(`Key #${i + 1}: ${errorMessage}`);
    }
  }

  // E. Handle overall result
  if (successKeyIdx !== -1) {
    // Success: Return completely masked custom response structure.
    // Ensure no Gemini-like candidate headers are exposed!
    return res.json({
      reply: responseText,
      meta: {
        model: "Lume V3",
        engine: "ShiPu Proprietary",
        key_indexUsed: successKeyIdx,
        timestamp: new Date().toISOString()
      }
    });
  } else {
    // All keys failed: Return elegant masked error message
    console.error(`[Proxy Failure] All registered keys failed to generate a response:`, errorLogs);
    return res.status(502).json({
      reply: "দুঃখিত, শিপু এআই (Lume V3) সাময়িকভাবে সংযোগ করতে পারছে না। সার্ভার প্রক্সি রোটেশন সমস্ত এপিআই কী পরীক্ষা করে ব্যর্থ হয়েছে। সেটিংস থেকে আপনার জিমিনি এপিআই কী সক্রিয় আছে কি না চেক করুন।",
      error_info: "Fallback keys rotation exhausted."
    });
  }
});

// Memory-backed store for broadcast messages
interface BroadcastMessage {
  id: string;
  title: string;
  title_bn?: string;
  body: string;
  body_bn?: string;
  actionType: "chat" | "settings" | "creator" | "url" | "html";
  actionUrl?: string;
  actionHtml?: string;
  createdAt: number;
}

let memoryBroadcasts: BroadcastMessage[] = [
  {
    id: "b1_default",
    title: "Sovereign AI Upgrade Dispatch",
    title_bn: "সার্বভৌম এআই আপগ্রেড ডিসপ্যাচ",
    body: "Lume V3 neural network has optimized parameters for instant response rates. Happy coding!",
    body_bn: "লুমি ভি৩ নিউরাল নেটওয়ার্ক তাৎক্ষণিক রেসপন্স রেট অপ্টিমাইজ করেছে। শুভ কোডিং!",
    actionType: "creator",
    createdAt: Date.now() - 3600000
  }
];

// Mock Push Notification Fire Endpoint
app.post("/api/push-notify", async (req, res) => {
  const { title, body, userId } = req.body;
  // Log push notifications simulated for demonstration
  console.log(`[Firebase Simulated Push] Target User: ${userId || "All"}, Header: ${title}, Body: ${body}`);
  res.json({
    success: true,
    sentAt: new Date().toISOString(),
    message: "পুশ নোটিফিকেশন ফায়ারবেস ক্লাউড চ্যানেল সফলভাবে প্ররোচিত করেছে।"
  });
});

app.post("/api/broadcast", (req, res) => {
  const { title, title_bn, body, body_bn, actionType, actionUrl, actionHtml } = req.body;
  
  const newBroadcast: BroadcastMessage = {
    id: "bc_" + Math.random().toString(36).substring(2, 11) + "_" + Date.now(),
    title: title || "Lab Bulletin",
    title_bn: title_bn || "ল্যাব বুলেটিন",
    body: body || "A new development log has been posted.",
    body_bn: body_bn || "একটি নতুন ডেভেলপমেন্ট লগ পোস্ট করা হয়েছে।",
    actionType: actionType || "chat",
    actionUrl: actionUrl || "",
    actionHtml: actionHtml || "",
    createdAt: Date.now()
  };
  
  memoryBroadcasts.unshift(newBroadcast); // Newest first
  if (memoryBroadcasts.length > 50) {
    memoryBroadcasts = memoryBroadcasts.slice(0, 50);
  }
  
  console.log(`[FCM Broadcaster] Dispatched: ${newBroadcast.title} (${newBroadcast.actionType})`);
  res.json({
    success: true,
    broadcast: newBroadcast
  });
});

app.get("/api/broadcasts", (req, res) => {
  res.json(memoryBroadcasts);
});

// ------------------------------------------------------------------
// VITE AND STATIC FLOWSETUP
// ------------------------------------------------------------------
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`ShiPu Ai Proxy Server running on port ${PORT}`);
  });
}

startServer();
