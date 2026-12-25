"use client";

import { useParams } from "next/navigation";
import { ChatPanel } from "@/components/match/chat-panel";

export default function MatchChatPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <div className="full-tool-page">
      <div className="page-intro"><p className="eyebrow">THE FAN STAND</p><h1>In the conversation.</h1><p>Match chat is public to read. Sign in to send a message; moderation happens before it appears.</p></div>
      <ChatPanel matchId={id} />
    </div>
  );
}
