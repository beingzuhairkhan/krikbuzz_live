"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Bot,
  LoaderCircle,
  Send,
  Sparkles,
  Mic,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { api } from "@/lib/api/client";
import { useMatchStore } from "@/stores/match.store";

const questionSchema = z.object({
  question: z
    .string()
    .trim()
    .min(3, "Ask at least 3 characters.")
    .max(500, "Keep your question under 500 characters."),
});
type QuestionForm = z.infer<typeof questionSchema>;

const suggestions = [
  "Who is the top scorer?",
  "What happened in the last over?",
  "Who is bowling?",
  "What is the current run rate?",
];

export function AskPanel({
  matchId,
  compact = false,
}: {
  matchId: string;
  compact?: boolean;
}) {
  const match = useMatchStore((state) => state.match);
  const form = useForm<QuestionForm>({
    resolver: zodResolver(questionSchema),
    defaultValues: { question: "" },
  });
  const ask = useMutation({
    mutationFn: (question: string) => api.ask(matchId, question),
  });
  const question = useWatch({ control: form.control, name: "question" });
  const [voiceError, setVoiceError] = useState("");

  const askByVoice = () => {
    type Recognition = {
      lang: string;
      onresult:
        | ((event: {
            results: ArrayLike<ArrayLike<{ transcript: string }>>;
          }) => void)
        | null;
      onerror: (() => void) | null;
      start: () => void;
    };
    const SpeechRecognition =
      (
        window as Window & {
          SpeechRecognition?: new () => Recognition;
          webkitSpeechRecognition?: new () => Recognition;
        }
      ).SpeechRecognition ??
      (window as Window & { webkitSpeechRecognition?: new () => Recognition })
        .webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceError("Voice input is not supported in this browser.");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = "en-IN";
    recognition.onresult = (event) => {
      const heard = event.results[0]?.[0]?.transcript?.trim();
      if (heard) {
        form.setValue("question", heard, { shouldValidate: true });
        ask.mutate(heard);
      }
    };
    recognition.onerror = () =>
      setVoiceError("Could not hear that. Try again.");
    setVoiceError("");
    recognition.start();
  };

  useEffect(() => {
    if (ask.isSuccess) form.reset({ question: "" });
  }, [ask.isSuccess, form]);

  const onSubmit = form.handleSubmit(({ question: value }) =>
    ask.mutate(value),
  );

  return (
    <section className={`panel ask-panel ${compact ? "compact-panel" : ""}`}>
      <div className="panel-heading">
        <div>
          <p className="eyebrow cyan-copy">MATCH INTELLIGENCE</p>
          <h2>Ask the match</h2>
        </div>
        <span className="panel-icon cyan-icon">
          <Bot aria-hidden="true" size={18} />
        </span>
      </div>
      {match && (
        <p className="panel-subtitle">
          Grounded in cycle {match.cycle} · innings {match.innings} data
        </p>
      )}
      <div className="suggestion-list">
        {suggestions.slice(0, compact ? 2 : 4).map((suggestion) => (
          <button
            className="suggestion-chip"
            key={suggestion}
            onClick={() => {
              form.setValue("question", suggestion, { shouldValidate: true });
              ask.reset();
            }}
            type="button"
          >
            {suggestion}
            <ArrowUpRight aria-hidden="true" size={12} />
          </button>
        ))}
      </div>
      <form className="ask-composer" method="post" onSubmit={onSubmit}>
        <label className="sr-only" htmlFor={`ask-${matchId}`}>
          Ask a question about this match
        </label>
        <textarea
          id={`ask-${matchId}`}
          maxLength={500}
          placeholder="Ask about this match…"
          rows={compact ? 2 : 3}
          {...form.register("question")}
        />
        <div className="ask-controls">
          <span className="character-count">{question?.length ?? 0}/500</span>
          <button
            aria-label="Ask by voice"
            className="send-button"
            onClick={askByVoice}
            type="button"
          >
            <Mic aria-hidden="true" size={16} />
          </button>
          <button
            aria-label="Send match question"
            className="send-button"
            disabled={!question?.trim() || ask.isPending}
            type="submit"
          >
            {ask.isPending ? (
              <LoaderCircle className="spin" size={17} />
            ) : (
              <Send aria-hidden="true" size={16} />
            )}
          </button>
        </div>
      </form>
      {voiceError && (
        <p className="form-error" role="status">
          {voiceError}
        </p>
      )}
      {form.formState.errors.question && (
        <p className="form-error" role="alert">
          {form.formState.errors.question.message}
        </p>
      )}
      {ask.isPending && (
        <div className="assistant-pending" aria-live="polite">
          <span className="typing-dots">
            <i />
            <i />
            <i />
          </span>
          Checking the match data…
        </div>
      )}
      {ask.data && (
        <article className="answer-card" aria-live="polite">
          <div className="answer-label">
            <Sparkles aria-hidden="true" size={14} /> MATCH ANSWER
          </div>
          <p>{ask.data.answer}</p>
        </article>
      )}
      {ask.isError && (
        <div className="inline-notice error-copy" role="alert">
          {ask.error.message}
          <button
            className="text-button"
            onClick={() => ask.mutate(question ?? "")}
            type="button"
          >
            Retry
          </button>
        </div>
      )}
      {!compact && (
        <p className="data-note">
          Answers use match facts supplied by the backend. Unsupported questions
          may be declined.
        </p>
      )}
    </section>
  );
}
