import React, { useEffect, useState, FormEvent } from "react";
import { CreatorInfo, SupportedLanguage } from "../types";
import { translations } from "../locales";
import { motion, AnimatePresence } from "motion/react";
import {
  User,
  Shield,
  Building,
  Award,
  Loader2,
  Save,
  Lock,
  Sparkles,
  Code2,
  Cpu,
  Fingerprint,
  PenTool,
  Bookmark
} from "lucide-react";

interface CreatorPortalProps {
  lang: SupportedLanguage;
  isUnlocked: boolean;
  setIsUnlocked: (val: boolean) => void;
}

export default function CreatorPortal({
  lang,
  isUnlocked,
  setIsUnlocked
}: CreatorPortalProps) {
  const [creator, setCreator] = useState<CreatorInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [editMode, setEditMode] = useState(false);
  const [form, setForm] = useState<CreatorInfo | null>(null);
  const [saving, setSaving] = useState(false);

  // Passcode gate state
  const [typedPasscode, setTypedPasscode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const t = translations[lang];

  const handleVerifyPasscode = async (e: FormEvent) => {
    e.preventDefault();
    if (!typedPasscode.trim()) return;
    setVerifying(true);
    setVerifyError(null);
    try {
      const res = await fetch("/api/verify-passcode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode: typedPasscode, target: "creator_json" })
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
    fetch("/api/creator")
      .then((res) => res.json())
      .then((data) => {
        setCreator(data);
        setForm(data);
        setLoading(false);
      })
      .catch((err) => {
        console.error("Failed to fetch creator:", err);
        setLoading(false);
      });
  }, []);

  const handleSave = async () => {
    if (!form) return;
    setSaving(true);
    try {
      const res = await fetch("/api/creator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form)
      });
      if (res.ok) {
        setCreator(form);
        setEditMode(false);
      }
    } catch (e) {
      console.error("Save failed", e);
    } finally {
      setSaving(false);
    }
  };

  const dName = creator ? (lang === "bn" ? creator.name_bn : creator.name) : t.creator_name;
  const dDesig = creator ? (lang === "bn" ? creator.designation_bn : creator.designation) : "";
  const dCompany = creator ? (lang === "bn" ? creator.company_bn : creator.company) : t.company_name;
  const dBio = creator ? (lang === "bn" ? creator.bio_bn : creator.bio) : "";
  const dExtraDetails = creator ? (lang === "bn" ? (creator.extraDetails_bn || creator.extraDetails) : (creator.extraDetails || creator.extraDetails_bn)) : "";

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      className="max-w-2xl mx-auto space-y-6 pb-12 text-[#ececec] font-sans px-2 select-none"
    >
      {loading ? (
        /* SKELETON LOADER */
        <div className="flex flex-col items-center justify-center p-16 text-[#ececec] font-mono text-xs gap-3.5 bg-[#171717] rounded-2xl border border-[#2f2f2f]">
          <Loader2 className="w-6 h-6 animate-spin text-[#808080]" />
          <span>{t.connecting}</span>
        </div>
      ) : (
        <div className="bg-[#171717] rounded-2xl p-6 border border-[#2f2f2f] shadow-sm space-y-6 text-left">
          
          {/* Header Actions row */}
          <div className="flex items-start justify-between border-b border-[#2f2f2f] pb-4">
            <div>
              <h2 className="text-xs font-semibold text-white flex items-center gap-2">
                <Award className="w-4.5 h-4.5 text-[#b4b4b4]" />
                {t.creator}
              </h2>
              <p className="text-[10px] text-[#808080] font-mono tracking-wider uppercase mt-1">LumeTech Core Lab Access</p>
            </div>
            
            <div className="flex items-center gap-2">
              {isUnlocked && (
                <button
                  onClick={() => {
                    setIsUnlocked(false);
                    setEditMode(false);
                  }}
                  className="text-xs px-3 py-1.5 rounded-xl bg-[#2f2f2f] hover:bg-[#383838] border border-[#383838] text-white font-medium transition-colors cursor-pointer flex items-center gap-1.5"
                  title={lang === "bn" ? "সেশন লক করুন" : "Lock Session"}
                  id="lock_creator_btn"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{lang === "bn" ? "লক" : "Lock"}</span>
                </button>
              )}
              <button
                onClick={() => setEditMode(!editMode)}
                className="text-xs px-3.5 py-1.5 rounded-xl bg-[#2f2f2f] hover:bg-[#383838] border border-[#383838] text-white font-semibold transition-colors cursor-pointer"
                id="toggle_edit_mode_creator_btn"
              >
                {editMode ? (lang === "bn" ? "বাতিল" : "Cancel") : (lang === "bn" ? "প্রোফাইল আপডেট করুন" : "Update Profile")}
              </button>
            </div>
          </div>

          {editMode && form ? (
            /* PASSPHRASE AUTHENTICATION FOR PROFILE UPDATES */
            !isUnlocked ? (
              <div className="max-w-md mx-auto bg-[#212121] rounded-2xl p-6 border border-[#2f2f2f] space-y-5 font-sans mt-4 relative">
                <div className="text-center space-y-1.5">
                  <h3 className="text-xs font-semibold uppercase text-white tracking-wider flex items-center justify-center gap-1.5 font-mono">
                    <Fingerprint className="w-4 h-4 text-[#808080]" />
                    <span>{lang === "bn" ? "তথ্য পরিবর্তন সুরক্ষাবলয়" : "Creator JSON Protection"}</span>
                  </h3>
                  <p className="text-[11px] text-[#808080] leading-relaxed">
                    {lang === "bn"
                      ? "সরাসরি creator.json প্রোফাইল ফাইলটি এডিট করতে ওয়ান-টাইম ডেভেলপার কোড লিখুন।"
                      : "Enter your one-time developer access passcode to write directly to database profile card."}
                  </p>
                </div>

                <form onSubmit={handleVerifyPasscode} className="space-y-4">
                  <input
                    type="password"
                    placeholder="••••••••••••"
                    value={typedPasscode}
                    onChange={(e) => setTypedPasscode(e.target.value)}
                    className="w-full bg-[#171717] border border-[#2f2f2f] rounded-xl p-3.5 text-xs font-mono text-center tracking-widest text-[#ececec] focus:outline-none focus:border-[#4f4f4f] placeholder-[#4f4f4f]"
                    id="creator_passcode_input"
                    autoComplete="current-password"
                  />

                  {verifyError && (
                    <p className="text-xs text-rose-400 font-medium text-center bg-rose-950/20 border border-rose-900/30 p-2.5 rounded-xl">
                      {verifyError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={verifying}
                    className="w-full py-3 bg-white hover:bg-[#ececec] text-black rounded-xl text-xs uppercase tracking-wider font-semibold cursor-pointer flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                    id="creator_passcode_submit_btn"
                  >
                    {verifying ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-black" />
                        <span>{lang === "bn" ? "ভেরিফাই হচ্ছে..." : "Verifying..."}</span>
                      </>
                    ) : (
                      <span>{lang === "bn" ? "অনুমোদন করুন" : "Authorize Updates"}</span>
                    )}
                  </button>
                </form>

                <div className="text-[10.5px] text-[#808080] text-center leading-relaxed border-t border-[#2f2f2f] pt-4 font-sans">
                  {lang === "bn"
                    ? "কোড পেতে চ্যাটের মাধ্যমে শিপু এআই কে বলুন: 'আমি ক্রিয়েটর পেইজের পাসওয়ার্ড চাচ্ছি'। এরপর সুরক্ষার জন্য আপনার ৭ ডিজিটের কোডটি প্রদান করুন।"
                    : "To obtain a passcode, ask ShiPu Ai 'I want creator passcode' in chat, and use your 7-digit security key to verify."}
                </div>
              </div>
            ) : (
              /* ACTIVE PROFILE EDIT FORM */
              <div className="space-y-4 text-xs font-mono text-[#cbd5e1]">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[#808080] block font-medium">Name (EN)</label>
                    <input
                      type="text"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs text-[#ececec] focus:outline-none focus:border-[#4f4f4f] font-sans"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-white block font-medium">Name (BN)</label>
                    <input
                      type="text"
                      value={form.name_bn}
                      onChange={(e) => setForm({ ...form, name_bn: e.target.value })}
                      className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs text-[#ececec] focus:outline-none focus:border-[#4f4f4f] font-sans"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[#808080] block font-medium">Designation (EN)</label>
                    <input
                      type="text"
                      value={form.designation}
                      onChange={(e) => setForm({ ...form, designation: e.target.value })}
                      className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs text-[#ececec] focus:outline-none focus:border-[#4f4f4f] font-sans"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-white block font-medium">Designation (BN)</label>
                    <input
                      type="text"
                      value={form.designation_bn}
                      onChange={(e) => setForm({ ...form, designation_bn: e.target.value })}
                      className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs text-[#ececec] focus:outline-none focus:border-[#4f4f4f] font-sans"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[#808080] block font-medium">Company (EN)</label>
                    <input
                      type="text"
                      value={form.company}
                      onChange={(e) => setForm({ ...form, company: e.target.value })}
                      className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs text-[#ececec] focus:outline-none focus:border-[#4f4f4f] font-sans"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-white block font-medium">Company (BN)</label>
                    <input
                      type="text"
                      value={form.company_bn}
                      onChange={(e) => setForm({ ...form, company_bn: e.target.value })}
                      className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs text-[#ececec] focus:outline-none focus:border-[#4f4f4f] font-sans"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[#808080] block font-medium">Bio (EN)</label>
                  <textarea
                    value={form.bio}
                    rows={2}
                    onChange={(e) => setForm({ ...form, bio: e.target.value })}
                    className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs text-[#ececec] focus:outline-none focus:border-[#4f4f4f] font-sans"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-white block font-medium">Bio (BN)</label>
                  <textarea
                    value={form.bio_bn}
                    rows={2}
                    onChange={(e) => setForm({ ...form, bio_bn: e.target.value })}
                    className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs text-[#ececec] focus:outline-none focus:border-[#4f4f4f] font-sans"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-white block font-medium">
                    {lang === "bn" ? "প্রোফাইল ইমেজ লিংক (Profile Picture URL)" : "Profile Picture URL"}
                  </label>
                  <input
                    type="text"
                    value={form.pictureUrl || ""}
                    onChange={(e) => setForm({ ...form, pictureUrl: e.target.value })}
                    placeholder="https://images.unsplash.com/... or /assets/..."
                    className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs text-[#ececec] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-white block font-medium">
                    {lang === "bn" ? "অতিরিক্ত বিবরণ / এক্সট্রা ডিটেইলস (HTML Supported)" : "Extra Details / Custom HTML (EN)"}
                  </label>
                  <textarea
                    value={form.extraDetails || ""}
                    rows={4}
                    onChange={(e) => setForm({ ...form, extraDetails: e.target.value })}
                    placeholder="<p>Credentials, images, or iframes here...</p>"
                    className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs text-[#ececec] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-white block font-medium">
                    {lang === "bn" ? "অতিরিক্ত বিবরণ (বাংলা - HTML Supported)" : "Extra Details / Custom HTML (BN)"}
                  </label>
                  <textarea
                    value={form.extraDetails_bn || ""}
                    rows={4}
                    onChange={(e) => setForm({ ...form, extraDetails_bn: e.target.value })}
                    placeholder="<p>অতিরিক্ত তথ্য বা কাস্টম এইচটিএমএল এখানে লিখুন...</p>"
                    className="w-full bg-[#212121] border border-[#2f2f2f] rounded-xl p-3 text-xs text-[#ececec] focus:outline-none"
                  />
                </div>

                <div className="pt-2">
                  <button
                    onClick={handleSave}
                    disabled={saving}
                    className="flex items-center gap-2 bg-white hover:bg-[#ececec] text-black font-semibold text-xs px-5 py-3 rounded-xl cursor-pointer transition-colors disabled:opacity-50 ml-auto font-sans uppercase tracking-wider"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>{lang === "bn" ? "পরিবর্তনগুলো সংরক্ষণ করুন" : "Save Profile Configuration"}</span>
                  </button>
                </div>
              </div>
            )
          ) : (
            /* DETAILED CREATOR CARD VIEW */
            <div className="flex flex-col md:flex-row gap-6 items-center md:items-start">
              
              {/* Profile Avatar with subtle neutral border */}
              <div className="relative w-28 h-28 flex-shrink-0 rounded-full p-0.5 border border-[#2f2f2f]">
                <div className="w-full h-full bg-[#212121] rounded-full flex flex-col items-center justify-center text-[#808080] overflow-hidden relative">
                  {creator?.pictureUrl ? (
                    <img
                      src={creator.pictureUrl}
                      alt={dName}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <User className="w-12 h-12 text-[#ececec]" />
                  )}
                </div>
                <span className="absolute bottom-1 right-1 flex h-3 w-3">
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500 border-2 border-[#171717]"></span>
                </span>
              </div>

              {/* Bio Details */}
              <div className="flex-1 space-y-4 text-center md:text-left">
                <div>
                  <h3 className="text-base font-semibold text-white tracking-tight">{dName}</h3>
                  <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 mt-2 text-[10px] font-mono tracking-wider">
                    <span className="bg-[#212121] border border-[#2f2f2f] px-2.5 py-1 rounded-md text-[#ececec] font-medium">
                      {dDesig}
                    </span>
                    <span className="flex items-center gap-1.5 bg-[#212121] border border-[#2f2f2f] px-2.5 py-1 rounded-md text-[#ececec] font-medium">
                      <Building className="w-3.5 h-3.5" />
                      {dCompany}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-[#b4b4b4] leading-relaxed font-sans">{dBio}</p>

                <div className="pt-2 flex flex-col sm:flex-row gap-3">
                  <div className="bg-[#212121] border border-[#2f2f2f] rounded-2xl p-4 flex-1 flex gap-3 text-left">
                    <Shield className="w-4 h-4 text-[#b4b4b4] flex-shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-xs font-semibold text-white font-display">Sovereign Encryption Gate</h4>
                      <p className="text-[10.5px] text-[#808080] leading-normal mt-1 font-sans">
                        Design led by LumeTech privacy principles protecting every interaction end-to-end.
                      </p>
                    </div>
                  </div>
                </div>

                {dExtraDetails && (
                  <div className="mt-6 border-t border-[#2f2f2f] pt-5 text-left font-sans text-xs text-[#b4b4b4] space-y-3.5 max-w-none">
                    <h4 className="text-[10px] font-bold text-[#ececec] mb-2 uppercase tracking-wider font-mono flex items-center gap-1.5">
                      <Bookmark className="w-3.5 h-3.5" />
                      <span>{lang === "bn" ? "অতিরিক্ত তথ্য ও ল্যাব নোটস" : "Additional Lab Notes"}</span>
                    </h4>
                    
                    <div 
                      className="prose prose-invert max-w-none [&_iframe]:w-full [&_iframe]:aspect-video [&_iframe]:rounded-2xl [&_iframe]:border-0 [&_img]:max-w-full [&_img]:rounded-2xl [&_img]:mx-auto"
                      dangerouslySetInnerHTML={{ __html: dExtraDetails }}
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="bg-[#171717]/40 border border-[#2f2f2f] rounded-2xl p-4.5 flex items-center gap-3">
        <Cpu className="w-4 h-4 text-[#808080] flex-shrink-0" />
        <p className="text-[10.5px] text-[#808080] font-sans leading-relaxed">{t.model_conception}</p>
      </div>
    </motion.div>
  );
}
