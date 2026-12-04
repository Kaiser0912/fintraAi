"use client";

// Ask (FIN-42): the chat screen from the redesign prototype. "Ask Fintra"
// heading, a welcome bubble, the conversation, then a bottom bar with a row
// of suggestion chips and the input with a Send button.

import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useChat } from "@/lib/chat/useChat";
import { MessageBubble } from "@/components/chat/MessageBubble";
import { SuggestionChips } from "@/components/chat/SuggestionChips";
import { ChatInput, type ChatInputHandle } from "@/components/chat/ChatInput";
import { PAGE_SUGGESTIONS, CHAT_WELCOME } from "@/components/chat/suggestions";

export default function ChatPage() {
  const chat = useChat({ trackUsage: true, sessionKey: "main" });
  const [input, setInput] = useState("");
  const inputRef = useRef<ChatInputHandle>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chat.messages, chat.activityLog]);

  const handleSend = async (text?: string) => {
    const value = (text ?? input).trim();
    if (!value) return;
    setInput("");
    inputRef.current?.resetHeight();
    await chat.send(value);
  };

  const handleSuggestion = (prompt: string, mode: "send" | "prefill") => {
    if (mode === "prefill") {
      setInput(prompt);
      inputRef.current?.focus();
      return;
    }
    void handleSend(prompt);
  };

  const handleReset = () => {
    chat.reset();
    setInput("");
    inputRef.current?.resetHeight();
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-y-auto px-5 pb-3 pt-5 sm:px-8 lg:pt-10">
        <div className="mx-auto flex max-w-3xl flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <h1 className="hidden text-[26px] font-extrabold tracking-tight text-[var(--ink)] lg:block">Ask Fintra</h1>
            {chat.messages.length > 0 && (
              <button
                onClick={handleReset}
                disabled={chat.isLoading}
                className="ml-auto inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-sm font-bold text-[var(--ink-2)] disabled:opacity-50"
              >
                <RefreshCw className="h-4 w-4" aria-hidden />
                New chat
              </button>
            )}
          </div>

          {/* Static welcome — UI chrome, not part of the shared session */}
          <MessageBubble message={CHAT_WELCOME} />
          {chat.messages.map((msg, i) => {
            const isLast = i === chat.messages.length - 1;
            return (
              <MessageBubble
                key={i}
                message={msg}
                activityLog={isLast ? chat.activityLog : []}
                isLoading={chat.isLoading}
                isLast={isLast}
                onResolveInterrupt={chat.resumeInterrupt}
                onSuggestion={handleSuggestion}
              />
            );
          })}
          <div ref={messagesEndRef} />
        </div>
      </div>

      <div className="border-t border-[var(--hairline)] bg-[var(--app-bg)] px-5 pb-3 pt-2 sm:px-8">
        <div className="mx-auto flex max-w-3xl flex-col gap-2">
          <SuggestionChips suggestions={PAGE_SUGGESTIONS} variant="row" disabled={chat.isLoading} onSelect={handleSuggestion} />
          <ChatInput
            ref={inputRef}
            value={input}
            onChange={setInput}
            onSend={() => handleSend()}
            onStop={chat.cancel}
            isLoading={chat.isLoading}
            placeholder="250 auto to office"
          />
          <div className="flex items-center justify-between gap-3">
            {chat.lastUsage ? (
              <span className="tnum text-xs text-[var(--ink-3)]">
                {(chat.lastUsage.inputTokens + chat.lastUsage.outputTokens).toLocaleString()} tokens
                {chat.lastUsage.cost > 0 ? ` · $${chat.lastUsage.cost.toFixed(5)}` : ""}
              </span>
            ) : (
              <span />
            )}
            <p className="text-xs text-[var(--ink-3)]">Fintra can make mistakes — check important numbers.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
