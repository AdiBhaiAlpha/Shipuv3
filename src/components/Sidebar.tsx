import { useState } from "react";
import { SupportedLanguage, ChatSession } from "../types";
import { translations } from "../locales";
import { motion, AnimatePresence } from "motion/react";
import {
  Plus,
  MessageSquare,
  Settings,
  User,
  Trash2,
  Globe2,
  CloudLightning,
  Sparkles,
  Menu,
  X,
  LogIn,
  LogOut,
  Search,
  Pin,
  Archive
} from "lucide-react";

interface SidebarProps {
  lang: SupportedLanguage;
  setLang: (lang: SupportedLanguage) => void;
  activeChatId: string | null;
  setActiveChatId: (id: string | null) => void;
  chatSessions: ChatSession[];
  onNewChat: () => void;
  onDeleteChat: (chatId: string) => void;
  onPinChat: (chatId: string) => void;
  onArchiveChat: (chatId: string) => void;
  activePanel: "chat" | "settings" | "creator";
  setActivePanel: (panel: "chat" | "settings" | "creator") => void;
  isOnline: boolean;
  syncEnabled: boolean;
  isOpenMobile: boolean;
  setIsOpenMobile: (open: boolean) => void;
  currentUser: any | null;
  onSignInWithGoogle: () => void;
  onSignOut: () => void;
}

export default function Sidebar({
  lang,
  setLang,
  activeChatId,
  setActiveChatId,
  chatSessions,
  onNewChat,
  onDeleteChat,
  onPinChat,
  onArchiveChat,
  activePanel,
  setActivePanel,
  isOnline,
  syncEnabled,
  isOpenMobile,
  setIsOpenMobile,
  currentUser,
  onSignInWithGoogle,
  onSignOut
}: SidebarProps) {
  const t = translations[lang];
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"recent" | "pinned" | "archived">("recent");

  const handleSelectChat = (id: string) => {
    setActiveChatId(id);
    setActivePanel("chat");
    setIsOpenMobile(false);
  };

  const handlePanelSelect = (p: "chat" | "settings" | "creator") => {
    setActivePanel(p);
    setIsOpenMobile(false);
  };

  // Filter sessions based on search query and current selected filter tab
  const filteredSessions = chatSessions.filter((s) => {
    const matchesSearch = s.title.toLowerCase().includes(searchQuery.toLowerCase());
    
    if (activeTab === "pinned") {
      return matchesSearch && s.pinned && !s.archived;
    }
    if (activeTab === "archived") {
      return matchesSearch && s.archived;
    }
    // "recent": everything that is NOT archived
    return matchesSearch && !s.archived;
  });

  const menuContent = (
    <div className="flex flex-col h-full bg-[#171717] text-[#ececec] border-r border-[#2f2f2f] overflow-hidden select-none">
      {/* Brand Header */}
      <div className="p-4.5 border-b border-[#2f2f2f] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-[#2f2f2f] flex items-center justify-center border border-[#383838]">
            <Sparkles className="w-4 h-4 text-[#ececec]" />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-white">ShiPu Ai</h1>
            <span className="text-[10px] text-[#808080] font-mono block tracking-wide">LumeTech Core</span>
          </div>
        </div>

        {/* Language selector toggle */}
        <button
          onClick={() => setLang(lang === "bn" ? "en" : "bn")}
          className="flex items-center gap-1.5 text-[11px] bg-[#212121] hover:bg-[#2f2f2f] border border-[#2f2f2f] text-[#ececec] px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
        >
          <Globe2 className="w-3.5 h-3.5 text-[#b4b4b4]" />
          <span className="font-medium tracking-wide">{lang === "bn" ? "EN" : "বাংলা"}</span>
        </button>
      </div>

      {/* Connection & Mode Banner */}
      <div className="px-4.5 py-2 border-b border-[#2f2f2f] bg-[#212121]/30 flex items-center justify-between text-[10px] font-mono text-[#808080]">
        <div className="flex items-center gap-1.5">
          {isOnline ? (
            <>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
              <span className="text-emerald-500/90 font-medium">{t.online}</span>
            </>
          ) : (
            <>
              <span className="h-1.5 w-1.5 rounded-full bg-orange-500"></span>
              <span className="text-orange-500/90 font-medium">{t.offline}</span>
            </>
          )}
        </div>
        
        {syncEnabled && (
          <div className="flex items-center gap-1 text-[#b4b4b4] font-medium uppercase tracking-wider">
            <CloudLightning className="w-3 h-3 text-[#b4b4b4]" />
            <span>{lang === "bn" ? "ক্লাউড সিঙ্ক" : "Cloud Sync"}</span>
          </div>
        )}
      </div>

      {/* Main Navigation tabs */}
      <div className="px-3 py-3.5 space-y-1 border-b border-[#2f2f2f]">
        <button
          onClick={() => handlePanelSelect("chat")}
          className={`flex items-center gap-3 w-full px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer text-left ${
            activePanel === "chat"
              ? "bg-[#2f2f2f] text-white border border-[#383838]"
              : "text-[#b4b4b4] hover:bg-[#212121] hover:text-white"
          }`}
        >
          <MessageSquare className="w-4 h-4 text-inherit" />
          <span>{lang === "bn" ? "এআই কথোপকথন" : "AI Conversation"}</span>
        </button>

        <button
          onClick={() => handlePanelSelect("settings")}
          className={`flex items-center gap-3 w-full px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer text-left ${
            activePanel === "settings"
              ? "bg-[#2f2f2f] text-white border border-[#383838]"
              : "text-[#b4b4b4] hover:bg-[#212121] hover:text-white"
          }`}
        >
          <Settings className="w-4 h-4 text-inherit" />
          <span>{t.settings}</span>
        </button>

        <button
          onClick={() => handlePanelSelect("creator")}
          className={`flex items-center gap-3 w-full px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer text-left ${
            activePanel === "creator"
              ? "bg-[#2f2f2f] text-white border border-[#383838]"
              : "text-[#b4b4b4] hover:bg-[#212121] hover:text-white"
          }`}
        >
          <User className="w-4 h-4 text-inherit" />
          <span>{t.creator}</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="px-3 pt-3">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-[#808080]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.search_placeholder}
            className="w-full bg-[#212121]/50 border border-[#2f2f2f] rounded-xl pl-8.5 pr-3 py-2 text-[11px] text-[#ececec] placeholder-[#808080] focus:outline-none focus:border-[#383838] transition font-sans"
          />
        </div>
      </div>

      {/* Category Tabs */}
      <div className="px-3 py-2 flex items-center gap-1 border-b border-[#2f2f2f]">
        <button
          onClick={() => setActiveTab("recent")}
          className={`flex-1 text-center py-1.5 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
            activeTab === "recent"
              ? "bg-[#2f2f2f] text-white border border-[#383838]"
              : "text-[#808080] hover:text-[#ececec]"
          }`}
        >
          {t.recent_chats}
        </button>
        <button
          onClick={() => setActiveTab("pinned")}
          className={`flex-1 text-center py-1.5 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
            activeTab === "pinned"
              ? "bg-[#2f2f2f] text-white border border-[#383838]"
              : "text-[#808080] hover:text-[#ececec]"
          }`}
        >
          {t.pinned_chats}
        </button>
        <button
          onClick={() => setActiveTab("archived")}
          className={`flex-1 text-center py-1.5 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
            activeTab === "archived"
              ? "bg-[#2f2f2f] text-white border border-[#383838]"
              : "text-[#808080] hover:text-[#ececec]"
          }`}
        >
          {t.archived_chats}
        </button>
      </div>

      {/* Chat History Header & New Chat Trigger */}
      <div className="px-4.5 pt-4 pb-2 flex items-center justify-between">
        <span className="text-[10px] font-medium tracking-wide text-[#808080] uppercase">
          {t.history_title}
        </span>
        <button
          onClick={onNewChat}
          className="flex items-center gap-1 bg-[#212121] hover:bg-[#2f2f2f] border border-[#2f2f2f] text-[#ececec] p-1.5 px-3 rounded-lg text-[10px] font-medium transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 text-[#b4b4b4]" />
          <span>{lang === "bn" ? "নতুন চ্যাট" : "New Chat"}</span>
        </button>
      </div>

      {/* Sessions Index list */}
      <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-0.5">
        {filteredSessions.length === 0 ? (
          <div className="mx-2.5 p-4 text-center rounded-xl border border-dashed border-[#2f2f2f] bg-[#212121]/10 mt-2">
            <p className="text-[10px] text-[#808080] leading-relaxed font-sans">{t.no_history}</p>
          </div>
        ) : (
          <div className="space-y-0.5">
            {filteredSessions.map((session) => {
              const isActive = activeChatId === session.chatId && activePanel === "chat";

              return (
                <div
                  key={session.chatId}
                  className={`group flex items-center justify-between rounded-xl p-2 px-3 text-xs transition-all cursor-pointer relative ${
                    isActive
                      ? "bg-[#212121] text-white border border-[#2f2f2f]"
                      : "text-[#b4b4b4] hover:bg-[#212121]/50 hover:text-white"
                  }`}
                  onClick={() => handleSelectChat(session.chatId)}
                >
                  <div className="flex items-center gap-2.5 overflow-hidden w-[68%]">
                    <MessageSquare className={`w-3.5 h-3.5 flex-shrink-0 ${isActive ? "text-white" : "text-[#808080]"}`} />
                    <span className="truncate text-[11px] leading-tight font-normal">{session.title}</span>
                  </div>

                  {/* Pin Indicator */}
                  {session.pinned && !isActive && (
                    <Pin className="w-2.5 h-2.5 text-[#808080] flex-shrink-0 absolute right-3 top-1/2 -translate-y-1/2 group-hover:hidden" />
                  )}

                  {/* Inline Action Triggers */}
                  <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 transition-opacity z-10">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onPinChat(session.chatId);
                      }}
                      className={`p-0.5 rounded hover:bg-[#2f2f2f] transition cursor-pointer ${
                        session.pinned ? "text-amber-400" : "text-[#808080] hover:text-[#ececec]"
                      }`}
                      title={session.pinned ? t.unpin_chat : t.pin_chat}
                    >
                      <Pin className="w-3 h-3" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onArchiveChat(session.chatId);
                      }}
                      className={`p-0.5 rounded hover:bg-[#2f2f2f] transition cursor-pointer ${
                        session.archived ? "text-emerald-400" : "text-[#808080] hover:text-[#ececec]"
                      }`}
                      title={session.archived ? t.unarchive_chat : t.archive_chat}
                    >
                      <Archive className="w-3 h-3" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteChat(session.chatId);
                      }}
                      className="p-0.5 hover:text-rose-400 rounded hover:bg-[#2f2f2f] transition cursor-pointer"
                      title={lang === "bn" ? "চ্যাট মুছুন" : "Delete Chat"}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Profile / Identity Area */}
      <div className="border-t border-[#2f2f2f] bg-[#212121]/20 p-3.5 space-y-2.5">
        {currentUser && !currentUser.isAnonymous ? (
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 w-[75%] overflow-hidden">
              {currentUser.photoURL ? (
                <img
                  src={currentUser.photoURL}
                  alt={currentUser.displayName || "User"}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full border border-[#2f2f2f] flex-shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-[#212121] border border-[#2f2f2f] flex items-center justify-center flex-shrink-0">
                  <User className="w-4 h-4 text-[#ececec]" />
                </div>
              )}
              <div className="overflow-hidden leading-tight text-left">
                <span className="text-[11px] font-semibold text-white block truncate">
                  {currentUser.displayName}
                </span>
                <span className="text-[9.5px] text-[#808080] block truncate">
                  {currentUser.email}
                </span>
              </div>
            </div>
            <button
              onClick={onSignOut}
              className="p-2 bg-[#212121] hover:bg-rose-950/30 hover:text-rose-400 border border-[#2f2f2f] hover:border-rose-900/30 text-[#b4b4b4] rounded-lg transition-colors cursor-pointer flex items-center justify-center flex-shrink-0"
              title={t.google_signout}
              id="google-signout-btn"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="space-y-1.5">
            <button
              onClick={onSignInWithGoogle}
              disabled={!isOnline}
              className="flex items-center justify-center gap-2 w-full bg-[#ececec] hover:bg-white text-[#171717] hover:text-black font-semibold text-xs px-3.5 py-2.5 rounded-xl transition-all shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              id="google-signin-btn"
            >
              <LogIn className="w-4 h-4 text-inherit" />
              <span>{t.google_signin}</span>
            </button>
          </div>
        )}
      </div>

      {/* Footer credits */}
      <div className="p-4 border-t border-[#2f2f2f] bg-[#212121]/30 text-center">
        <p className="text-[9px] text-[#808080] font-mono tracking-wide leading-relaxed">{t.credits}</p>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Persistent Sidebar */}
      <div className="hidden lg:block w-64 h-screen flex-shrink-0">
        {menuContent}
      </div>

      {/* Mobile Floating Trigger - only if not in active chat panel to avoid duplicates */}
      {activePanel !== "chat" && (
        <div className="lg:hidden fixed top-3 left-3 z-40">
          <button
            onClick={() => setIsOpenMobile(true)}
            className="bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 text-zinc-300 p-2 rounded-xl shadow-md flex items-center justify-center cursor-pointer transition-colors"
          >
            <Menu className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Mobile Drawer */}
      <AnimatePresence>
        {isOpenMobile && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/60 backdrop-blur-xs"
              onClick={() => setIsOpenMobile(false)}
            />

            {/* Sliding Panel */}
            <motion.div
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 26, stiffness: 240 }}
              className="relative w-72 max-w-[80vw] h-full z-10 flex flex-col"
            >
              <div className="absolute top-3.5 right-[-45px] z-50">
                <button
                  onClick={() => setIsOpenMobile(false)}
                  className="bg-[#171717] border border-[#2f2f2f] text-[#ececec] p-2 rounded-xl shadow-md cursor-pointer flex items-center justify-center transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {menuContent}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
