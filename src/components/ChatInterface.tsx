import React, { useEffect, useRef, useState } from "react";
import { Message, SupportedLanguage } from "../types";
import { translations } from "../locales";
import { decryptData } from "../crypto";
import { motion, AnimatePresence } from "motion/react";
import { marked } from "marked";
import {
  Send,
  User,
  Bot,
  Sparkles,
  Terminal,
  HelpCircle,
  Code2,
  PenTool,
  BrainCircuit,
  MessageSquareOff,
  Paperclip,
  Mic,
  Square,
  Copy,
  Check,
  ExternalLink,
  ChevronDown,
  ChevronRight,
  Download,
  CheckCircle2,
  Lock,
  ArrowRight,
  Activity,
  Menu,
  Volume2
} from "lucide-react";

interface ChatInterfaceProps {
  lang: SupportedLanguage;
  activeChatId: string | null;
  messages: Message[];
  loading: boolean;
  onSendMessage: (text: string) => void;
  syncEnabled: boolean;
  setIsOpenMobile?: (open: boolean) => void;
}

// Global typography font scale fallback helper
const fontClass = "font-sans antialiased tracking-normal";

// Structure definition for parsed blocks
interface MarkdownBlock {
  id: string;
  type: "heading" | "list" | "blockquote" | "table" | "hr" | "code" | "json" | "terminal" | "otp" | "math" | "mermaid" | "paragraph";
  level?: number;
  ordered?: boolean;
  items?: string[];
  taskStates?: boolean[];
  headers?: string[];
  rows?: string[][];
  language?: string;
  content: string;
  otpLabel?: string;
}

// Bulletproof helper to copy only clean, raw text to the device clipboard
async function copyToClipboard(text: string): Promise<boolean> {
  const cleanText = text.trim().replace(/[\u200B-\u200D\uFEFF]/g, "");
  
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(cleanText);
      return true;
    } catch (err) {
      console.error("Navigator clipboard write failed:", err);
    }
  }

  try {
    const textArea = document.createElement("textarea");
    textArea.value = cleanText;
    textArea.style.top = "0";
    textArea.style.left = "0";
    textArea.style.position = "fixed";
    textArea.style.opacity = "0";
    
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    
    const range = document.createRange();
    range.selectNodeContents(textArea);
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
    textArea.setSelectionRange(0, 999999);
    
    const success = document.execCommand("copy");
    document.body.removeChild(textArea);
    if (success) return true;
  } catch (err) {
    console.error("execCommand fallback failed:", err);
  }

  return false;
}

// Strictly verify if text starts with { or [ and is valid parseable JSON
function tryParseJSON(text: string): any {
  const trimmed = text.trim();
  if ((trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]"))) {
    try {
      return JSON.parse(trimmed);
    } catch (e) {
      return null;
    }
  }
  return null;
}

// Extract OTP/Access/Verification codes based on sentence context and structure
function parseSentenceContextOTP(text: string): { code: string; label: string; beforeText: string; afterText: string } | null {
  const keywords = [
    { kw: "verification code", label: "Verification Code" },
    { kw: "access code", label: "Access Code" },
    { kw: "authentication code", label: "Authentication Code" },
    { kw: "security code", label: "Security Code" },
    { kw: "one-time password", label: "One-Time Password (OTP)" },
    { kw: "one time password", label: "One-Time Password (OTP)" },
    { kw: "verification pin", label: "PIN Code" },
    { kw: "otp code", label: "One-Time Password (OTP)" },
    { kw: "one-time passcode", label: "One-Time Passcode" },
    { kw: "one time passcode", label: "One-Time Passcode" },
    { kw: "access passcode", label: "Access Passcode" },
    { kw: "verification passcode", label: "Verification Passcode" },
    { kw: "passcode", label: "Passcode" },
    { kw: "otp", label: "One-Time Password (OTP)" },
    { kw: "pin", label: "PIN Code" }
  ];

  const lowerText = text.toLowerCase();
  let matchedKeyword = null;
  for (const item of keywords) {
    if (item.kw.length <= 3) {
      const regex = new RegExp(`\\b${item.kw}\\b`, "i");
      if (regex.test(text)) {
        matchedKeyword = item;
        break;
      }
    } else {
      if (lowerText.includes(item.kw)) {
        matchedKeyword = item;
        break;
      }
    }
  }

  if (!matchedKeyword) return null;

  // Pattern matches word segments potentially wrapped in markdown formatting (like **, __, or `)
  const tokenRegex = /(\*+|_+|`+)?([A-Za-z0-9]+(?:[\-_#@$!%?&/]+[A-Za-z0-9]+)*)(\*+|_+|`+)?/g;
  let match;
  
  const ignoreWords = new Set([
    "your", "code", "from", "with", "this", "that", "have", "been", "sent", "text", 
    "user", "pass", "http", "html", "node", "vite", "test", "is", "for", "the", "and", 
    "here", "to", "you", "my", "me", "our", "are", "was", "were"
  ]);

  while ((match = tokenRegex.exec(text)) !== null) {
    const fullMatchText = match[0];
    const cleanWord = match[2];
    
    if (cleanWord.length >= 4 && cleanWord.length <= 12) {
      const hasDigit = /\d/.test(cleanWord);
      const isAllUppercase = cleanWord === cleanWord.toUpperCase() && /[A-Z]/.test(cleanWord);
      const isIgnored = ignoreWords.has(cleanWord.toLowerCase());

      if ((hasDigit || isAllUppercase) && !isIgnored) {
        const wordStart = match.index;
        const wordEnd = wordStart + fullMatchText.length;
        
        const beforeSub = text.substring(0, wordStart);
        const afterSub = text.substring(wordEnd);
        
        const hasKeywordBefore = matchedKeyword.kw.length <= 3 
          ? new RegExp(`\\b${matchedKeyword.kw}\\b`, "i").test(beforeSub)
          : beforeSub.toLowerCase().includes(matchedKeyword.kw);
          
        const hasKeywordAfter = matchedKeyword.kw.length <= 3 
          ? new RegExp(`\\b${matchedKeyword.kw}\\b`, "i").test(afterSub)
          : afterSub.toLowerCase().includes(matchedKeyword.kw);

        if (hasKeywordBefore || hasKeywordAfter) {
          const cleanBefore = beforeSub.trim().replace(/[:=\s\-\*,]+$/, "");
          const cleanAfter = afterSub.trim().replace(/^[:=\s\-\*,]+/, "");

          return {
            code: cleanWord,
            label: matchedKeyword.label,
            beforeText: cleanBefore,
            afterText: cleanAfter
          };
        }
      }
    }
  }

  return null;
}

// Transform AST tokens to extract OTP card elements dynamically
function transformTokensForOTP(tokens: any[]): any[] {
  const result: any[] = [];
  
  for (const token of tokens) {
    if (token.type === "paragraph" || token.type === "text") {
      const otpInfo = parseSentenceContextOTP(token.text);
      if (otpInfo) {
        if (otpInfo.beforeText.trim()) {
          const beforeTokens = marked.lexer(otpInfo.beforeText);
          if (beforeTokens.length > 0) {
            result.push(...transformTokensForOTP(beforeTokens));
          } else {
            result.push({
              type: "paragraph",
              text: otpInfo.beforeText,
              tokens: [{ type: "text", text: otpInfo.beforeText }]
            });
          }
        }
        
        result.push({
          type: "otp-card",
          code: otpInfo.code,
          label: otpInfo.label
        });
        
        if (otpInfo.afterText.trim()) {
          const afterTokens = marked.lexer(otpInfo.afterText);
          if (afterTokens.length > 0) {
            result.push(...transformTokensForOTP(afterTokens));
          } else {
            result.push({
              type: "paragraph",
              text: otpInfo.afterText,
              tokens: [{ type: "text", text: otpInfo.afterText }]
            });
          }
        }
      } else {
        result.push(token);
      }
    } else if (token.type === "list") {
      if (token.items && Array.isArray(token.items)) {
        const newItems = token.items.map((item: any) => {
          if (item.tokens && Array.isArray(item.tokens)) {
            return {
              ...item,
              tokens: transformTokensForOTP(item.tokens)
            };
          }
          return item;
        });
        result.push({
          ...token,
          items: newItems
        });
      } else {
        result.push(token);
      }
    } else if (token.type === "blockquote") {
      if (token.tokens && Array.isArray(token.tokens)) {
        result.push({
          ...token,
          tokens: transformTokensForOTP(token.tokens)
        });
      } else {
        result.push(token);
      }
    } else {
      result.push(token);
    }
  }
  
  return result;
}

// ------------------------------------------------------------------
// HIGH-FIDELITY CLIENT-SIDE MERMAID RENDERER (SVG)
// ------------------------------------------------------------------
interface MermaidData {
  type: "flowchart" | "sequence" | "unknown";
  direction?: string;
  nodes: { id: string; label: string; shape: "rect" | "circle" | "diamond" }[];
  edges: { from: string; to: string; label?: string; style?: string }[];
  participants: string[];
  seqMessages: { from: string; to: string; text: string; dashed: boolean }[];
}

function parseMermaidCode(code: string): MermaidData {
  const lines = code.split("\n");
  const nodes: { id: string; label: string; shape: "rect" | "circle" | "diamond" }[] = [];
  const edges: { from: string; to: string; label?: string; style?: string }[] = [];
  let type: "flowchart" | "sequence" | "unknown" = "unknown";
  let direction = "TD";

  const participants: string[] = [];
  const seqMessages: { from: string; to: string; text: string; dashed: boolean }[] = [];

  for (let line of lines) {
    line = line.trim();
    if (!line || line.startsWith("%%")) continue;

    if (line.includes("graph TD") || line.includes("flowchart TD") || line.includes("graph TB")) {
      type = "flowchart";
      direction = "TD";
      continue;
    }
    if (line.includes("graph LR") || line.includes("flowchart LR")) {
      type = "flowchart";
      direction = "LR";
      continue;
    }
    if (line.includes("sequenceDiagram")) {
      type = "sequence";
      continue;
    }

    if (type === "flowchart") {
      // Parse node definitions, e.g., A[Label], B(Label), C{Label}
      const nodeDefMatch = line.match(/^([a-zA-Z0-9_-]+)\s*(?:\[(.*?)\]|\((.*?)\)|\{(.*?)\})/);
      if (nodeDefMatch) {
        const id = nodeDefMatch[1];
        const label = nodeDefMatch[2] || nodeDefMatch[3] || nodeDefMatch[4] || id;
        const shape = nodeDefMatch[2] ? "rect" : nodeDefMatch[3] ? "circle" : nodeDefMatch[4] ? "diamond" : "rect";
        if (!nodes.find(n => n.id === id)) {
          nodes.push({ id, label, shape });
        }
        continue;
      }

      // Parse edge linkages, e.g., A --> B or A -->|text| B
      const linkMatch = line.match(/([a-zA-Z0-9_-]+)\s*(-+>|\.-+>|=+>)\s*(?:\|(.*?)\|)?\s*([a-zA-Z0-9_-]+)/);
      if (linkMatch) {
        const from = linkMatch[1];
        const style = linkMatch[2];
        const label = linkMatch[3] || "";
        const to = linkMatch[4];

        if (!nodes.find(n => n.id === from)) {
          nodes.push({ id: from, label: from, shape: "rect" });
        }
        if (!nodes.find(n => n.id === to)) {
          nodes.push({ id: to, label: to, shape: "rect" });
        }
        edges.push({ from, to, label, style });
      }
    } else if (type === "sequence") {
      if (line.startsWith("participant ")) {
        const p = line.replace("participant ", "").trim();
        if (!participants.includes(p)) participants.push(p);
        continue;
      }

      // Parse message exchanges, e.g., Alice->>Bob: hello
      const msgMatch = line.match(/^([a-zA-Z0-9_-]+)\s*(-+>>|--+>>)\s*([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
      if (msgMatch) {
        const from = msgMatch[1];
        const arrow = msgMatch[2];
        const to = msgMatch[3];
        const text = msgMatch[4];
        const dashed = arrow.includes("--");

        if (!participants.includes(from)) participants.push(from);
        if (!participants.includes(to)) participants.push(to);

        seqMessages.push({ from, to, text, dashed });
      }
    }
  }

  if (type === "unknown") {
    // If we didn't match a header, but there are arrows, assume flowchart
    if (code.includes("-->") || code.includes("->")) {
      type = "flowchart";
    }
  }

  return { type, direction, nodes, edges, participants, seqMessages };
}

function MermaidRenderer({ code }: { code: string }) {
  const [activeTab, setActiveTab] = useState<"visual" | "code">("visual");
  const data = parseMermaidCode(code);

  if (data.type === "unknown") {
    return <CodeBlock code={code} language="mermaid" />;
  }

  return (
    <div className="my-5 rounded-2xl border border-zinc-800/40 bg-zinc-950 overflow-hidden shadow-sm">
      {/* Tab bar header */}
      <div className="flex items-center justify-between px-4 py-2 bg-zinc-900 border-b border-zinc-800/40 select-none">
        <div className="flex items-center gap-2">
          <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 font-semibold">
            Mermaid Diagram
          </span>
        </div>
        <div className="flex gap-1.5">
          <button
            onClick={() => setActiveTab("visual")}
            className={`text-[10px] px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
              activeTab === "visual"
                ? "bg-zinc-800 text-white"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            Diagram
          </button>
          <button
            onClick={() => setActiveTab("code")}
            className={`text-[10px] px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
              activeTab === "code"
                ? "bg-zinc-800 text-white"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            Source
          </button>
        </div>
      </div>

      <div className="p-5 overflow-x-auto bg-zinc-950/40 flex justify-center min-h-[160px]">
        {activeTab === "code" ? (
          <pre className="font-mono text-xs text-zinc-400 leading-relaxed text-left w-full overflow-x-auto">
            <code>{code}</code>
          </pre>
        ) : data.type === "flowchart" ? (
          <div className="w-full max-w-lg flex flex-col items-center py-2">
            {/* Draw flowchart using beautiful native HTML nodes for perfect layout wrapping and crisp text */}
            <div className={`flex ${data.direction === "LR" ? "flex-row items-center gap-6" : "flex-col items-center gap-8"} w-full justify-center`}>
              {data.nodes.map((node, nIdx) => {
                const incomingEdges = data.edges.filter(e => e.to === node.id);
                const isDecision = node.shape === "diamond";

                return (
                  <div key={node.id} className="flex flex-col items-center relative">
                    {/* Render incoming labels if any */}
                    {incomingEdges.length > 0 && (
                      <div className="flex flex-col items-center mb-1">
                        {incomingEdges.map((edge, eIdx) => edge.label ? (
                          <span key={eIdx} className="text-[9px] font-mono bg-zinc-900 border border-zinc-800/60 px-1.5 py-0.5 rounded text-zinc-400 mb-1">
                            {edge.label}
                          </span>
                        ) : null)}
                        {/* Connecting line */}
                        <div className={`w-[1px] h-4 bg-zinc-800 ${data.direction === "LR" ? "rotate-90 origin-top" : ""}`} />
                      </div>
                    )}

                    <motion.div
                      initial={{ scale: 0.95, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: "spring", damping: 15, delay: nIdx * 0.05 }}
                      className={`px-4 py-2.5 border text-xs font-medium text-center shadow-xs transition-colors min-w-[90px] select-text
                        ${isDecision 
                          ? "bg-zinc-900 border-amber-500/40 text-amber-300 rotate-45 aspect-square flex items-center justify-center rounded-xl"
                          : "bg-zinc-900/90 border-zinc-800 text-zinc-100 rounded-xl"
                        }`}
                    >
                      <span className={isDecision ? "-rotate-45 block max-w-[60px] truncate" : "block"}>
                        {node.label}
                      </span>
                    </motion.div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* Sequence Diagram visual rendering */
          <div className="w-full max-w-md py-4 font-sans">
            {/* Participants headers */}
            <div className="flex justify-between border-b border-zinc-800/60 pb-3 mb-6">
              {data.participants.map((p) => (
                <div key={p} className="px-3 py-1.5 bg-zinc-900 border border-zinc-800 text-zinc-200 rounded-xl text-[11px] font-mono font-medium tracking-wide">
                  👤 {p}
                </div>
              ))}
            </div>

            {/* Steps map */}
            <div className="space-y-4">
              {data.seqMessages.map((msg, idx) => {
                const fromIdx = data.participants.indexOf(msg.from);
                const toIdx = data.participants.indexOf(msg.to);
                const isForward = fromIdx < toIdx;

                return (
                  <motion.div
                    key={idx}
                    initial={{ opacity: 0, x: isForward ? -10 : 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    className="relative py-2 border border-zinc-900 bg-zinc-900/30 rounded-xl p-3"
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono mb-1 text-zinc-400">
                      <span className="font-semibold text-zinc-300">{msg.from}</span>
                      <span>{msg.dashed ? "⤎ dashed exchange ⤏" : "⤏ sequence exchange ⤎"}</span>
                      <span className="font-semibold text-zinc-300">{msg.to}</span>
                    </div>
                    <div className="text-xs text-white font-medium pl-1 leading-relaxed">
                      {msg.text}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------
// HIGH-FIDELITY LATEX MATH BLOCK RENDERER
// ------------------------------------------------------------------
function MathInline({ formula }: { formula: string }) {
  // Simple LaTeX replacements for clean representation of symbols
  const formatted = formula
    .replace(/\\frac\s*{(.*?)}\s*{(.*?)}/g, "$1/$2")
    .replace(/\\sqrt\s*{(.*?)}/g, "√($1)")
    .replace(/\\int/g, "∫")
    .replace(/\\sum/g, "∑")
    .replace(/\\pi/g, "π")
    .replace(/\\theta/g, "θ")
    .replace(/\\sigma/g, "σ")
    .replace(/\\alpha/g, "α")
    .replace(/\\beta/g, "β")
    .replace(/\\lambda/g, "λ")
    .replace(/\\Delta/g, "Δ")
    .replace(/\\mu/g, "μ")
    .replace(/\\omega/g, "ω")
    .replace(/\\phi/g, "φ")
    .replace(/\^2/g, "²")
    .replace(/\^3/g, "³")
    .replace(/_i/g, "ᵢ")
    .replace(/_n/g, "ₙ");

  return (
    <span className="font-serif italic font-semibold text-zinc-100 px-1 tracking-wide bg-zinc-900/40 rounded border border-zinc-800/20 text-[13.5px]">
      {formatted}
    </span>
  );
}

function MathBlock({ formula }: { formula: string }) {
  // Simple layout formatter for LaTeX fraction arrays or basic multi-line math blocks
  const isFraction = formula.includes("\\frac");
  let numerator = "";
  let denominator = "";

  if (isFraction) {
    const match = formula.match(/\\frac\s*{(.*?)}\s*{(.*?)}/);
    if (match) {
      numerator = match[1];
      denominator = match[2];
    }
  }

  const cleanFormula = formula
    .replace(/\\int/g, "∫")
    .replace(/\\sum/g, "∑")
    .replace(/\\pi/g, "π")
    .replace(/\\theta/g, "θ")
    .replace(/\\sigma/g, "σ")
    .replace(/\\alpha/g, "α")
    .replace(/\\beta/g, "β")
    .replace(/\\lambda/g, "λ")
    .replace(/\\Delta/g, "Δ")
    .replace(/\\mu/g, "μ")
    .replace(/\\omega/g, "ω")
    .replace(/\\phi/g, "φ")
    .replace(/\^2/g, "²")
    .replace(/\^3/g, "³")
    .replace(/_i/g, "ᵢ")
    .replace(/_n/g, "ₙ")
    .trim();

  return (
    <div className="my-5 p-5 rounded-2xl border border-zinc-800/40 bg-zinc-900/20 flex flex-col items-center justify-center select-text">
      <div className="flex items-center gap-1 text-[10px] font-mono text-zinc-500 uppercase tracking-widest mb-3 select-none">
        <Activity className="w-3.5 h-3.5 text-zinc-500 animate-pulse" />
        <span>Sovereign Equation</span>
      </div>

      <div className="font-serif text-lg text-white font-medium tracking-wide leading-relaxed py-2 flex items-center justify-center">
        {isFraction && numerator ? (
          <div className="flex items-center gap-2">
            <span className="text-zinc-400">f(x) = </span>
            <div className="flex flex-col items-center px-1">
              <span className="px-2 pb-1 border-b border-zinc-700 text-center">{numerator}</span>
              <span className="px-2 pt-1 text-center">{denominator}</span>
            </div>
            {cleanFormula.includes("e^") && (
              <span className="pl-1">
                e<sup>{cleanFormula.split("e^")[1] || ""}</sup>
              </span>
            )}
          </div>
        ) : (
          <span className="text-center italic">{cleanFormula}</span>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------
// COPY CODE & SYNTAX HIGHLIGHTING UTILITIES
// ------------------------------------------------------------------
function highlightCode(code: string, language: string): React.ReactNode {
  const lang = language.toLowerCase();
  if (lang === "html" || lang === "xml") {
    const parts = code.split(/(<\/?[a-zA-Z0-9:-]+(?:\s+[a-zA-Z0-9:-]+(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?)*\s*\/?>)/);
    return (
      <>
        {parts.map((part, i) => {
          if (part.startsWith("<")) {
            const isClosing = part.startsWith("</");
            const tagMatch = part.match(/^<\/?([a-zA-Z0-9:-]+)/);
            const tagName = tagMatch ? tagMatch[1] : "";
            return (
              <span key={i} className="text-rose-400">
                {"<"}{isClosing ? "/" : ""}
                <span className="text-blue-400">{tagName}</span>
                {part.slice(isClosing ? tagName.length + 2 : tagName.length + 1).replace(/>$/, "")}
                {part.endsWith("/>") ? "/>" : ">"}
              </span>
            );
          }
          return part;
        })}
      </>
    );
  }

  const tokens: { type: string; text: string }[] = [];
  let lastIdx = 0;
  const fullRegex = /(\/\/.*|\/\*[\s\S]*?\*\/|#.*)|(["'`])(?:\\.|[^\\])*?\2|\b(\d+)\b|\b(const|let|var|function|return|import|export|from|class|extends|if|else|for|while|async|await|try|catch|finally|new|this|throw|typeof|def|elif|except|lambda|with|as|print|package|public|private|protected|static|void|int|string|boolean|any|interface|type)\b/g;

  let match;
  while ((match = fullRegex.exec(code)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ type: "text", text: code.slice(lastIdx, match.index) });
    }
    if (match[1]) {
      tokens.push({ type: "comment", text: match[1] });
    } else if (match[2] || code[match.index] === '"' || code[match.index] === "'" || code[match.index] === '`') {
      const strMatch = code.slice(match.index).match(/^((["'`])(?:\\.|[^\\])*?\2)/);
      const strText = strMatch ? strMatch[1] : match[0];
      tokens.push({ type: "string", text: strText });
      fullRegex.lastIndex = match.index + strText.length;
    } else if (match[3]) {
      tokens.push({ type: "number", text: match[3] });
    } else if (match[4]) {
      tokens.push({ type: "keyword", text: match[4] });
    }
    lastIdx = fullRegex.lastIndex;
  }
  if (lastIdx < code.length) {
    tokens.push({ type: "text", text: code.slice(lastIdx) });
  }

  return (
    <>
      {tokens.map((tok, i) => {
        if (tok.type === "keyword") {
          return <span key={i} className="text-pink-400 font-semibold">{tok.text}</span>;
        } else if (tok.type === "string") {
          return <span key={i} className="text-emerald-400">{tok.text}</span>;
        } else if (tok.type === "number") {
          return <span key={i} className="text-amber-400">{tok.text}</span>;
        } else if (tok.type === "comment") {
          return <span key={i} className="text-zinc-500 italic">{tok.text}</span>;
        }
        return tok.text;
      })}
    </>
  );
}

function CodeBlock({ code, language }: { code: string; language: string }) {
  const [copied, setCopied] = useState(false);
  const [wrap, setWrap] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      console.warn("Clipboard access failed:", e);
    }
  };

  return (
    <div className="my-5 rounded-xl border border-zinc-800/40 bg-zinc-950 overflow-hidden font-mono text-xs shadow-sm">
      <div className="flex items-center justify-between px-4 py-2 bg-zinc-900 border-b border-zinc-800/40 text-zinc-400 select-none">
        <div className="flex items-center gap-1.5 font-semibold text-[10px] uppercase tracking-wider text-zinc-300">
          <Terminal className="w-3.5 h-3.5 text-zinc-400" />
          <span>{language || "code"}</span>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setWrap(!wrap)}
            type="button"
            className="text-[10px] text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            {wrap ? "Scroll" : "Wrap"}
          </button>
          <button
            onClick={handleCopy}
            type="button"
            className="flex items-center gap-1 text-[10px] text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-400" />
                <span className="text-emerald-400 font-semibold">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copy Code</span>
              </>
            )}
          </button>
        </div>
      </div>
      <div className={`p-4 overflow-x-auto text-zinc-200 leading-relaxed select-text ${wrap ? "whitespace-pre-wrap break-all" : "whitespace-pre"}`}>
        <code>{highlightCode(code, language)}</code>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------
// COLLAPSIBLE JSON TREE VIEW COMPONENT
// ------------------------------------------------------------------
function CollapsibleJSONNode({ data, label, isLast = true, depth = 0 }: { data: any; label?: string; isLast?: boolean; depth?: number; key?: any }) {
  const [collapsed, setCollapsed] = useState(depth > 1);

  const isObject = data !== null && typeof data === "object";
  const type = Array.isArray(data) ? "array" : typeof data;

  if (!isObject) {
    return (
      <div className="pl-4 font-mono text-xs leading-relaxed flex items-baseline">
        {label && <span className="text-blue-400 mr-1.5">"{label}":</span>}
        {type === "string" ? (
          <span className="text-emerald-400">"{data}"</span>
        ) : type === "number" ? (
          <span className="text-amber-400">{data}</span>
        ) : type === "boolean" ? (
          <span className="text-teal-400">{data ? "true" : "false"}</span>
        ) : data === null ? (
          <span className="text-rose-400">null</span>
        ) : (
          <span>{String(data)}</span>
        )}
        {!isLast && <span className="text-zinc-500">,</span>}
      </div>
    );
  }

  const isArr = Array.isArray(data);
  const keys = isArr ? data : Object.keys(data);
  const count = isArr ? data.length : keys.length;
  const opener = isArr ? "[" : "{";
  const closer = isArr ? "]" : "}";

  return (
    <div className="pl-4 font-mono text-xs leading-relaxed">
      <div className="flex items-center cursor-pointer select-none py-0.5 hover:bg-zinc-900/40 rounded px-1 -ml-1" onClick={() => setCollapsed(!collapsed)}>
        <span className="text-zinc-500 text-[9px] mr-1 transition-transform duration-150" style={{ transform: collapsed ? "rotate(0deg)" : "rotate(90deg)" }}>
          ▶
        </span>
        {label && <span className="text-blue-400 mr-1.5">"{label}":</span>}
        <span className="text-zinc-400">{opener}</span>
        {collapsed && (
          <span className="bg-zinc-900 text-zinc-400 text-[10px] px-1 py-0.2 rounded mx-1 border border-zinc-800/40">
            {count} {count === 1 ? "item" : "items"}
          </span>
        )}
        {collapsed && <span className="text-zinc-400">{closer}</span>}
        {collapsed && !isLast && <span className="text-zinc-500">,</span>}
      </div>

      {!collapsed && (
        <div className="border-l border-zinc-800 pl-1.5 ml-1 space-y-0.5 my-0.5">
          {isArr
            ? data.map((val: any, idx: number) => (
                <CollapsibleJSONNode key={idx} data={val} isLast={idx === count - 1} depth={depth + 1} />
              ))
            : Object.entries(data).map(([key, val]: [string, any], idx: number) => (
                <CollapsibleJSONNode key={key} label={key} data={val} isLast={idx === count - 1} depth={depth + 1} />
              ))}
        </div>
      )}

      {!collapsed && (
        <div className="text-zinc-400">
          {closer}
          {!isLast && ","}
        </div>
      )}
    </div>
  );
}

function CollapsibleJSONViewer({ jsonText }: { jsonText: string }) {
  const [copied, setCopied] = useState(false);
  const [parsedData, setParsedData] = useState<any>(null);
  const [parseError, setParseError] = useState(false);
  const [showToast, setShowToast] = useState(false);

  useEffect(() => {
    try {
      setParsedData(JSON.parse(jsonText));
      setParseError(false);
    } catch (e) {
      setParseError(true);
    }
  }, [jsonText]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(jsonText);
      setCopied(true);
      setShowToast(true);
      setTimeout(() => setCopied(false), 2000);
      setTimeout(() => setShowToast(false), 2500);
    } catch (e) {
      console.warn("Clipboard failed", e);
    }
  };

  const handleDownload = () => {
    try {
      const blob = new Blob([JSON.stringify(parsedData || jsonText, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "neural_response.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error("Download failed", e);
    }
  };

  if (parseError) {
    return <CodeBlock code={jsonText} language="json" />;
  }

  return (
    <div className="my-5 rounded-2xl border border-zinc-800/40 bg-zinc-950 overflow-hidden shadow-sm relative">
      <div className="flex items-center justify-between px-4 py-2.5 bg-zinc-900 border-b border-zinc-800/40 select-none">
        <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-wider font-semibold text-zinc-300">
          <span className="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>
          <span>{Array.isArray(parsedData) ? "JSON Array" : "JSON Object"}</span>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={handleDownload}
            type="button"
            className="text-[10px] text-zinc-400 hover:text-white flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </button>
          <button
            onClick={handleCopy}
            type="button"
            className="text-[10px] text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            {copied ? "Copied" : "Copy JSON"}
          </button>
        </div>
      </div>
      <div className="p-4 overflow-x-auto text-zinc-300">
        <CollapsibleJSONNode data={parsedData} isLast={true} depth={0} />
      </div>

      <AnimatePresence>
        {showToast && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="absolute bottom-3 right-3 bg-zinc-900 border border-zinc-800 px-3 py-1.5 rounded-xl text-emerald-400 text-[10px] font-mono flex items-center gap-1.5 z-20"
          >
            <Check className="w-3.5 h-3.5" />
            <span>✓ JSON Copied</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ------------------------------------------------------------------
// TERMINAL LOG BLOCK RENDERER
// ------------------------------------------------------------------
function TerminalBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      console.warn("Clipboard failed", e);
    }
  };

  return (
    <div className="my-5 rounded-2xl border border-zinc-800/40 bg-zinc-950 overflow-hidden font-mono text-xs shadow-sm">
      <div className="flex items-center justify-between px-4 py-2 bg-zinc-900 border-b border-zinc-800/40 text-zinc-500 select-none">
        <div className="flex items-center gap-1.5">
          <div className="flex gap-1">
            <span className="w-2 h-2 rounded-full bg-rose-500/80" />
            <span className="w-2 h-2 rounded-full bg-amber-500/80" />
            <span className="w-2 h-2 rounded-full bg-emerald-500/80" />
          </div>
          <span className="text-[9px] font-semibold text-zinc-400 uppercase tracking-widest ml-1">Terminal</span>
        </div>
        <button
          onClick={handleCopy}
          type="button"
          className="text-[10px] text-zinc-400 hover:text-white transition-colors cursor-pointer"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <div className="p-4 overflow-x-auto text-emerald-500 leading-relaxed select-text bg-[#080808]">
        {code.split("\n").map((line, idx) => {
          const isCommand = line.trim().startsWith("$") || line.trim().startsWith(">");
          return (
            <div key={idx} className="flex gap-2">
              {isCommand ? (
                <>
                  <span className="text-zinc-500 select-none">$</span>
                  <span className="text-zinc-200 font-semibold">{line.replace(/^[$>]\s*/, "")}</span>
                </>
              ) : (
                <span className="text-zinc-400">{line}</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------
// HIGH-FIDELITY SECURE OTP VERIFICATION CARD (CHATGPT STYLE)
// ------------------------------------------------------------------
function OTPCard({ otp, label }: { otp: string; label: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const success = await copyToClipboard(otp);
    if (success) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="my-6 max-w-sm mx-auto select-none">
      <motion.div
        whileHover={{ y: -1 }}
        onClick={handleCopy}
        className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 text-center shadow-lg cursor-pointer hover:border-zinc-700 hover:bg-zinc-900/80 transition-all duration-200 relative group"
      >
        <div className="flex items-center justify-center gap-1.5 text-xs text-zinc-500 font-semibold uppercase tracking-widest mb-3">
          <Lock className="w-3.5 h-3.5 text-emerald-500" />
          <span>{label || "Verification Code"}</span>
        </div>
        
        {/* Large monospace, centered code */}
        <div className="font-mono text-3xl font-extrabold tracking-[0.2em] text-white py-2 pl-3 bg-zinc-950/60 rounded-xl border border-zinc-800/40 select-all">
          {otp}
        </div>

        <div className="mt-4 flex justify-center">
          <span className={`text-[11px] px-3 py-1.5 rounded-lg border font-medium flex items-center gap-1.5 transition-colors duration-200 ${
            copied 
              ? "bg-emerald-950/40 border-emerald-800 text-emerald-400" 
              : "bg-zinc-950/40 border-zinc-800 text-zinc-400 group-hover:text-white group-hover:border-zinc-700"
          }`}>
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>✓ Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Code</span>
              </>
            )}
          </span>
        </div>
      </motion.div>
    </div>
  );
}

// Pre-process math blocks and custom list systems so they are correctly parsed into the AST
function preprocessMarkdown(text: string): string {
  let processed = text;

  // 1. Convert math blocks: $$ math $$ -> ```math-block ... ```
  processed = processed.replace(/\$\$\s*([\s\S]*?)\s*\$\$/g, "\n```math-block\n$1\n```\n");
  
  // 2. Convert inline math: $ math $ -> `math-inline:math`
  processed = processed.replace(/\$([^$\n]+)\$/g, " `math-inline:$1` ");

  // 3. Normalize custom ordered lists: Bengali digits, Roman numerals, Alphabet
  const lines = processed.split("\n");
  const bnDigitsToEn: { [key: string]: string } = {
    "১": "1", "২": "2", "৩": "3", "৪": "4", "৫": "5",
    "৬": "6", "৭": "7", "৮": "8", "৯": "9", "০": "0"
  };

  const normalizedLines = lines.map(line => {
    // Match Bengali list starts, e.g., "১. " or "  ২. "
    const bnMatch = line.match(/^(\s*)([১-৯][০-৯]*)\.(\s+.*)$/);
    if (bnMatch) {
      const indent = bnMatch[1];
      const digits = bnMatch[2];
      const rest = bnMatch[3];
      const enDigits = digits.split("").map(c => bnDigitsToEn[c] || c).join("");
      return `${indent}${enDigits}. [bn-marker:${digits}]${rest}`;
    }

    // Match Roman list starts, e.g., "I. " or "iv. "
    const romanMatch = line.match(/^(\s*)([ivxlcdmIVXLCDM]+)\.(\s+.*)$/);
    if (romanMatch) {
      const indent = romanMatch[1];
      const roman = romanMatch[2];
      const rest = romanMatch[3];
      return `${indent}1. [roman-marker:${roman}]${rest}`;
    }

    // Match Alphabetic list starts, e.g., "a. " or "B. "
    const alphaMatch = line.match(/^(\s*)([a-zA-Z])\.(\s+.*)$/);
    if (alphaMatch && !/^(I|i)$/.test(alphaMatch[2])) {
      const indent = alphaMatch[1];
      const alpha = alphaMatch[2];
      const rest = alphaMatch[3];
      return `${indent}1. [alpha-marker:${alpha}]${rest}`;
    }

    return line;
  });

  return normalizedLines.join("\n");
}

// AST Token Renderers
function RenderTokens({ tokens }: { tokens: any[] }): React.ReactElement | null {
  if (!tokens || !Array.isArray(tokens)) return null;
  return (
    <>
      {tokens.map((tok, idx) => (
        <RenderToken key={idx} token={tok} />
      ))}
    </>
  );
}

function RenderToken({ token }: { token: any; key?: any }): React.ReactElement | null {
  if (!token) return null;

  const motionProps = {
    initial: { opacity: 0, y: 3 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.15, ease: "easeOut" }
  };

  switch (token.type) {
    case "space":
      return null;

    case "otp-card":
      return (
        <motion.div {...motionProps}>
          <OTPCard otp={token.code} label={token.label} />
        </motion.div>
      );

    case "heading": {
      const Tag = `h${Math.min(6, Math.max(1, token.depth))}` as any;
      const sizeClass =
        token.depth === 1 ? "text-xl font-semibold tracking-tight text-white mb-2.5 mt-5 font-sans" :
        token.depth === 2 ? "text-lg font-semibold tracking-tight text-white mb-2 mt-4 font-sans" :
        token.depth === 3 ? "text-base font-semibold text-zinc-100 mb-1.5 mt-3.5 font-sans" :
        "text-sm font-semibold text-zinc-100 mb-1 mt-3 font-sans";

      return (
        <motion.div {...motionProps}>
          <Tag className={`${sizeClass} select-text`}>
            {token.tokens ? <RenderTokens tokens={token.tokens} /> : token.text}
          </Tag>
        </motion.div>
      );
    }

    case "blockquote":
      return (
        <motion.blockquote {...motionProps} className="my-4 border-l-2 border-zinc-700 pl-4 italic text-zinc-400 select-text font-sans bg-zinc-900/10 py-1.5 rounded-r-lg">
          {token.tokens ? <RenderTokens tokens={token.tokens} /> : token.text}
        </motion.blockquote>
      );

    case "code": {
      // JSON Validation & Priority Rendering
      const jsonVal = tryParseJSON(token.text);
      if ((token.lang === "json" || !token.lang) && jsonVal) {
        return (
          <motion.div {...motionProps}>
            <CollapsibleJSONViewer jsonText={token.text} />
          </motion.div>
        );
      }
      
      // Math Block Detection
      if (token.lang === "math-block") {
        return (
          <motion.div {...motionProps}>
            <MathBlock formula={token.text} />
          </motion.div>
        );
      }

      // Mermaid Diagrams
      if (token.lang === "mermaid" || token.text.startsWith("graph ") || token.text.startsWith("flowchart ") || token.text.startsWith("sequenceDiagram")) {
        return (
          <motion.div {...motionProps}>
            <MermaidRenderer code={token.text} />
          </motion.div>
        );
      }

      // Terminal Logs
      if (["terminal", "bash", "sh", "cmd", "shell"].includes(token.lang || "")) {
        return (
          <motion.div {...motionProps}>
            <TerminalBlock code={token.text} />
          </motion.div>
        );
      }

      // Standard Code Blocks
      return (
        <motion.div {...motionProps}>
          <CodeBlock code={token.text} language={token.lang || "code"} />
        </motion.div>
      );
    }

    case "table":
      return (
        <motion.div {...motionProps} className="my-4 overflow-x-auto rounded-xl border border-zinc-800/40 bg-zinc-950/20 shadow-xs">
          <table className="w-full text-xs text-zinc-300 font-sans border-collapse text-left select-text">
            <thead>
              <tr className="bg-zinc-900/60 border-b border-zinc-800/50">
                {token.header?.map((cell: any, i: number) => (
                  <th key={i} className="px-4 py-2.5 font-semibold text-white text-left">
                    {cell.tokens ? <RenderTokens tokens={cell.tokens} /> : cell.text}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/30">
              {token.rows?.map((row: any, rIdx: number) => (
                <tr key={rIdx} className="hover:bg-zinc-900/20 transition-colors">
                  {row.map((cell: any, cIdx: number) => (
                    <td key={cIdx} className="px-4 py-2 leading-normal">
                      {cell.tokens ? <RenderTokens tokens={cell.tokens} /> : cell.text}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </motion.div>
      );

    case "hr":
      return (
        <motion.hr {...motionProps} className="border-t border-zinc-800/40 my-6" />
      );

    case "list": {
      return (
        <motion.div {...motionProps} className="space-y-1.5 pl-4 my-3 font-sans text-sm text-zinc-200">
          {token.items?.map((item: any, idx: number) => {
            const isTask = item.task;
            const isChecked = item.checked;
            
            let markerText = token.ordered ? `${idx + token.start || 1}.` : "•";
            let rawText = item.text || "";

            const bnMatch = rawText.match(/^\[bn-marker:([^\]]+)\]/);
            const romanMatch = rawText.match(/^\[roman-marker:([^\]]+)\]/);
            const alphaMatch = rawText.match(/^\[alpha-marker:([^\]]+)\]/);

            if (bnMatch) {
              markerText = `${bnMatch[1]}.`;
            } else if (romanMatch) {
              markerText = `${romanMatch[1]}.`;
            } else if (alphaMatch) {
              markerText = `${alphaMatch[1]}.`;
            }

            const stripMarkers = (tokensList: any[]) => {
              if (!tokensList) return;
              for (const tok of tokensList) {
                if (tok.text) {
                  tok.text = tok.text.replace(/^\[(bn|roman|alpha)-marker:[^\]]+\]/, "");
                }
                if (tok.tokens) {
                  stripMarkers(tok.tokens);
                }
              }
            };

            if (item.tokens) {
              stripMarkers(item.tokens);
            }

            return (
              <div key={idx} className="flex items-start gap-2.5">
                {isTask ? (
                  <span className="mt-0.5 select-none">
                    {isChecked ? (
                      <span className="flex items-center justify-center w-3.5 h-3.5 bg-white border border-zinc-300 text-black rounded text-[9px] font-bold">✓</span>
                    ) : (
                      <span className="inline-block w-3.5 h-3.5 bg-zinc-900 border border-zinc-700 rounded-sm" />
                    )}
                  </span>
                ) : (
                  <span className="text-zinc-500 font-medium select-none min-w-[20px] text-right font-mono">
                    {markerText}
                  </span>
                )}
                <div className="flex-1 select-text">
                  {item.tokens ? <RenderTokens tokens={item.tokens} /> : item.text.replace(/^\[(bn|roman|alpha)-marker:[^\]]+\]/, "")}
                </div>
              </div>
            );
          })}
        </motion.div>
      );
    }

    case "paragraph":
      return (
        <motion.p {...motionProps} className="text-[13.5px] leading-relaxed text-zinc-200 select-text font-sans my-2.5">
          {token.tokens ? <RenderTokens tokens={token.tokens} /> : token.text}
        </motion.p>
      );

    case "text":
      return (
        <span className="text-[13.5px] leading-relaxed select-text font-sans">
          {token.tokens ? <RenderTokens tokens={token.tokens} /> : token.text}
        </span>
      );

    // Inline formatting elements (AST based, never leaks raw markdown characters)
    case "strong":
      return (
        <strong className="font-semibold text-white">
          {token.tokens ? <RenderTokens tokens={token.tokens} /> : token.text}
        </strong>
      );

    case "em":
      return (
        <em className="italic text-zinc-300">
          {token.tokens ? <RenderTokens tokens={token.tokens} /> : token.text}
        </em>
      );

    case "codespan": {
      // Inline Math Handler
      if (token.text.startsWith("math-inline:")) {
        return <MathInline formula={token.text.slice(12)} />;
      }
      return (
        <code className="font-mono text-[12px] bg-zinc-900 border border-zinc-800 px-1 py-0.5 rounded text-zinc-200 mx-0.5">
          {token.text}
        </code>
      );
    }

    case "br":
      return <br />;

    case "del":
      return (
        <del className="line-through text-zinc-500">
          {token.tokens ? <RenderTokens tokens={token.tokens} /> : token.text}
        </del>
      );

    case "link":
      return (
        <a
          href={token.href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-white hover:text-zinc-400 font-medium underline transition-colors inline-flex items-center gap-0.5"
        >
          <span>{token.tokens ? <RenderTokens tokens={token.tokens} /> : token.text}</span>
          <ExternalLink className="w-3 h-3 text-zinc-500" />
        </a>
      );

    case "image":
      return (
        <img
          src={token.href}
          alt={token.text}
          referrerPolicy="no-referrer"
          className="rounded-xl border border-zinc-800/40 max-w-full h-auto my-3"
        />
      );

    case "escape":
      return <span>{token.text}</span>;

    default:
      return <span>{token.text || ""}</span>;
  }
}

function FormattedMessageText({ text }: { text: string }) {
  // Preprocess Markdown
  const preprocessedText = preprocessMarkdown(text);
  
  // Parse AST using Marked
  const rawTokens = marked.lexer(preprocessedText);
  
  // Transform tokens to extract verification codes directly from the AST
  const finalTokens = transformTokensForOTP(rawTokens);

  return (
    <div className="space-y-3">
      <RenderTokens tokens={finalTokens} />
    </div>
  );
}

// ------------------------------------------------------------------
// AUTO-RESISING TEXT COMPOSER
// ------------------------------------------------------------------
function ComposerTextarea({
  value,
  onChange,
  onKeyDown,
  placeholder,
  disabled
}: {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  placeholder: string;
  disabled: boolean;
}) {
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const textarea = areaRef.current;
    if (textarea) {
      textarea.style.height = "auto";
      textarea.style.height = `${Math.min(textarea.scrollHeight, 180)}px`;
    }
  }, [value]);

  return (
    <textarea
      ref={areaRef}
      value={value}
      onChange={onChange}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      disabled={disabled}
      rows={1}
      className="w-full bg-transparent text-white text-sm focus:outline-none resize-none placeholder-zinc-500 leading-relaxed max-h-[180px] py-1 h-[24px]"
      style={{ overflowY: "auto" }}
    />
  );
}

// ------------------------------------------------------------------
// MAIN CHAT INTERFACE COMPONENT (CHATGPT STYLE)
// ------------------------------------------------------------------
export default function ChatInterface({
  lang,
  activeChatId,
  messages,
  loading,
  onSendMessage,
  syncEnabled,
  setIsOpenMobile
}: ChatInterfaceProps) {
  const [inputText, setInputText] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const t = translations[lang];

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  const handleSendSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim() || loading || !activeChatId) return;
    onSendMessage(inputText.trim());
    setInputText("");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendSubmit();
    }
  };

  // Modern minimal template starters
  const starterPrompts = [
    {
      title: lang === "bn" ? "সার্বভৌম এআই" : "Sovereign AI",
      desc: lang === "bn" ? "লুমি ভি৩ এর নিউরাল মডেল ডিজাইন কেমন?" : "Explain Lume V3's private core.",
      icon: BrainCircuit,
      query: lang === "bn" 
        ? "লুমি ভি৩ (Lume V3) এর স্থাপত্য এবং এটি কিভাবে কাজ করে সংক্ষেপে বুঝিয়ে বলো।" 
        : "Explain Lume V3's private cloud parameters and internal weights in brief."
    },
    {
      title: lang === "bn" ? "প্রাইভেসি গেট" : "Privacy Routing",
      desc: lang === "bn" ? "এন্ড-টু-এন্ড লোকাল এনক্রিপশন বুঝিয়ে দাও।" : "Explain how client-side scrambling works.",
      icon: PenTool,
      query: lang === "bn"
        ? "শিপু এআই-এর এন্ড-টু-এন্ড লোকাল ক্লায়েন্ট-সাইড এনক্রিপশন এবং সিকিউরিটি কোডের সুবিধাগুলো ব্যাখ্যা করো।"
        : "Explain the features of end-to-end encryption in ShiPu Ai."
    },
    {
      title: lang === "bn" ? "বাংলা সাহিত্য" : "Bengali Writing",
      desc: lang === "bn" ? "একটি আধুনিক বাংলা কবিতা রচনা করো।" : "Compose a modern lyrical poem in Bengali.",
      icon: Code2,
      query: lang === "bn"
        ? "বসন্তের রূপ ও মানুষের আবেগ জড়িয়ে একটি ৪ লাইনের মিষ্টি আধুনিক বাংলা কবিতা লিখে দাও।"
        : "Compose a beautiful short lyrical poem about spring in Bengali."
    },
    {
      title: lang === "bn" ? "প্রোগ্রামিং সাপোর্ট" : "Dev Automation",
      desc: lang === "bn" ? "নিরাপদ এক্সপ্রেস এপিআই রাউটিং কোড তৈরি।" : "Draft a secure Express key rotation controller.",
      icon: HelpCircle,
      query: lang === "bn"
        ? "কী রোটেশন ও এরর হ্যান্ডলিং সহ একটি নুড জেএস এক্সপ্রেস প্রক্সি সার্ভার কন্ট্রোলারের ডেমো কোড তৈরি করো।"
        : "Draft a clean Node.js Express proxy controller featuring key rotation and fallbacks."
    }
  ];

  return (
    <div className="flex flex-col h-full bg-zinc-950 overflow-hidden relative">
      {activeChatId ? (
        <>
          {/* Active Chat Top Header - Lightweight & Compact */}
          <header className="px-4 py-2.5 bg-zinc-950/80 backdrop-blur-md border-b border-zinc-900/40 flex items-center justify-between z-20 select-none">
            <div className="flex items-center gap-2.5">
              {/* Sleek Mobile Menu toggle */}
              {setIsOpenMobile && (
                <button
                  onClick={() => setIsOpenMobile(true)}
                  className="lg:hidden p-1.5 -ml-1 hover:bg-zinc-900 text-zinc-400 hover:text-white rounded-lg transition-colors cursor-pointer"
                  title="Open History"
                >
                  <Menu className="w-4 h-4" />
                </button>
              )}

              <div className="flex items-center gap-1.5 bg-zinc-900 px-3 py-1 rounded-xl border border-zinc-800/40">
                <Sparkles className="w-3.5 h-3.5 text-zinc-400" />
                <span className="text-[11.5px] font-medium text-zinc-200">Lume V3</span>
                <span className="text-[10px] text-zinc-500">•</span>
                <span className="text-[10px] text-zinc-400">Core</span>
              </div>
            </div>

            {/* Ingress status display */}
            <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-500">
              <span className="inline-flex items-center gap-1 text-zinc-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>Online</span>
              </span>
              <span>•</span>
              <span className="text-zinc-500">latency: 12ms</span>
            </div>
          </header>

          {/* Messaging scroll viewport */}
          <div className="flex-1 overflow-y-auto px-4 md:px-0 py-6 space-y-8 scrollbar-thin select-text">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center p-6 space-y-8 select-none max-w-2xl mx-auto">
                {/* Minimal Header */}
                <div className="text-center space-y-2 mt-4">
                  <motion.div
                    initial={{ scale: 0.96, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.4 }}
                    className="w-10 h-10 mx-auto flex items-center justify-center rounded-xl bg-zinc-900 border border-zinc-800/40"
                  >
                    <Bot className="w-5 h-5 text-zinc-300" />
                  </motion.div>
                  <div className="space-y-0.5">
                    <h1 className="text-lg font-medium text-zinc-100 tracking-tight">
                      {lang === "bn" ? "আমি আপনাকে আজ কীভাবে সাহায্য করতে পারি?" : "How can I help you today?"}
                    </h1>
                    <p className="text-[9px] font-mono text-zinc-500 uppercase tracking-widest">
                      Sovereign Bengali Neural Intelligence Gateway
                    </p>
                  </div>
                </div>

                {/* Grid Template Starters */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-xl">
                  {starterPrompts.map((p, idx) => {
                    const IconComp = p.icon;
                    return (
                      <motion.button
                        key={idx}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: idx * 0.04, duration: 0.25 }}
                        onClick={() => onSendMessage(p.query)}
                        className="flex gap-3 text-left p-3 rounded-xl border border-zinc-900 hover:border-zinc-800 bg-zinc-950/40 hover:bg-zinc-900/30 transition-all cursor-pointer group"
                      >
                        <div className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800/40 flex-shrink-0 flex items-center justify-center h-7 w-7 text-zinc-400 group-hover:text-white transition-colors">
                          <IconComp className="w-3.5 h-3.5" />
                        </div>
                        <div className="overflow-hidden">
                          <h4 className="text-[11px] font-medium text-zinc-200 group-hover:text-white transition-colors leading-tight">
                            {p.title}
                          </h4>
                          <p className="text-[10px] text-zinc-500 truncate mt-0.5 leading-normal font-sans">
                            {p.desc}
                          </p>
                        </div>
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-8 max-w-3xl mx-auto pb-4">
                <AnimatePresence initial={false}>
                  {messages.map((m) => {
                    const isUser = m.sender === "user";
                    const decryptedText = decryptData(m.text);

                    return (
                      <motion.div
                        key={m.id}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ type: "spring", damping: 20 }}
                        className={`flex gap-4 ${isUser ? "justify-end" : "justify-start pl-1"}`}
                      >
                        {/* Assistant Icon */}
                        {!isUser && (
                          <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800/40 text-zinc-300 flex items-center justify-center flex-shrink-0 select-none mt-1">
                            <Bot className="w-4 h-4 text-zinc-400" />
                          </div>
                        )}

                        <div className={`space-y-1.5 ${isUser ? "max-w-[70%]" : "flex-1 max-w-[88%]"}`}>
                          {/* Message Bubbles - Minimalist & Natural */}
                          {isUser ? (
                            <div className="rounded-2xl p-3 px-4.5 text-sm leading-relaxed text-zinc-100 bg-zinc-900 border border-zinc-800/20 text-left select-text shadow-xs">
                              <FormattedMessageText text={decryptedText} />
                            </div>
                          ) : (
                            <div className="text-left select-text pr-2 py-0.5 text-zinc-200">
                              <FormattedMessageText text={decryptedText} />
                            </div>
                          )}
                          
                          {/* Compact Subtle Timestamps */}
                          <div className={`text-[9px] font-mono text-zinc-500 flex items-center gap-1.5 px-1.5 select-none opacity-40 hover:opacity-100 transition-opacity ${isUser ? "justify-end" : "justify-start"}`}>
                            <span>
                              {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                            <span>•</span>
                            <span className="uppercase text-[8px] tracking-widest">
                              {isUser ? "encrypted" : "sovereign node"}
                            </span>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>

                {/* Pulsing Response Loader */}
                {loading && (
                  <motion.div
                    initial={{ opacity: 0, y: 2 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex gap-4 pl-1"
                  >
                    <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800/40 text-zinc-400 flex items-center justify-center flex-shrink-0 select-none mt-1">
                      <Bot className="w-4 h-4 text-zinc-400" />
                    </div>
                    <div className="space-y-1.5 flex-1 max-w-[85%] mt-1.5">
                      <div className="flex items-center gap-2">
                        <span className="relative flex h-1.5 w-1.5">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-zinc-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-zinc-400"></span>
                        </span>
                        <span className="text-xs text-zinc-500 font-sans tracking-wide leading-none">{t.loading_ai}</span>
                      </div>
                    </div>
                  </motion.div>
                )}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          {/* Chat Composer - Floating & Sleek */}
          <div className="px-4 pb-4 pt-1.5 z-10 bg-gradient-to-t from-zinc-950 via-zinc-950 to-transparent">
            <div className="max-w-3xl mx-auto relative flex flex-col items-center">
              
              {/* Auto-growing Text Composer Container */}
              <form 
                onSubmit={handleSendSubmit}
                className="w-full bg-zinc-900/95 border border-zinc-800/60 focus-within:border-zinc-700/80 focus-within:ring-1 focus-within:ring-zinc-700/30 rounded-[24px] pl-4 pr-3 py-3 text-xs flex flex-col gap-2 transition-all shadow-sm"
              >
                {/* Input row */}
                <div className="flex items-start gap-2.5">
                  <ComposerTextarea
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={t.chat_placeholder}
                    disabled={loading}
                  />
                </div>

                {/* Actions row inside composer bar */}
                <div className="flex items-center justify-between border-t border-zinc-800/40 pt-2.5 mt-1 select-none">
                  {/* Left Controls: Attachment, Mic, Model Badge */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
                      title="Attach payload"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer flex items-center gap-1"
                      title="Voice Command"
                    >
                      <Mic className="w-4 h-4" />
                    </button>
                    
                    {/* Compact Engine Badge */}
                    <span className="text-[10px] text-zinc-500 bg-zinc-950/60 border border-zinc-800/40 px-2 py-0.5 rounded-md font-mono font-medium">
                      ENG: LUME_V3
                    </span>
                  </div>

                  {/* Right Action: Send / Stop button */}
                  <div>
                    {loading ? (
                      <button
                        type="button"
                        className="bg-white text-black hover:bg-zinc-200 p-2 rounded-full flex items-center justify-center cursor-pointer transition-all h-8 w-8 shadow-xs"
                        title="Stop Generation"
                      >
                        <Square className="w-3.5 h-3.5 fill-black" />
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={!inputText.trim()}
                        className="bg-white text-black hover:bg-zinc-200 p-2 rounded-full flex items-center justify-center cursor-pointer transition-all disabled:opacity-10 disabled:pointer-events-none h-8 w-8 shadow-xs"
                      >
                        <Send className="w-3.5 h-3.5 fill-black" />
                      </button>
                    )}
                  </div>
                </div>
              </form>

              {/* Bottom disclaimer label */}
              <div className="flex justify-center mt-2.5">
                <span className="text-[9.5px] text-zinc-600 font-mono tracking-wide">
                  LumeTech Privacy Gateway v3.1.2 • Zero Trace Data Scrambler
                </span>
              </div>

            </div>
          </div>
        </>
      ) : (
        /* Unselected session panel - Ultra minimal */
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4 select-none">
          <div className="p-4.5 rounded-2xl bg-zinc-900 border border-zinc-800/40">
            <MessageSquareOff className="w-7 h-7 text-zinc-500" />
          </div>
          <div className="max-w-xs space-y-1">
            <h3 className="text-xs font-semibold text-white tracking-wide">No Active Session</h3>
            <p className="text-[10.5px] text-zinc-500 leading-relaxed font-sans">
              Choose an existing chat session from the history sidebar or click "New Chat" to spin up a sovereign channel.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
