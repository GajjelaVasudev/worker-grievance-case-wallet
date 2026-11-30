export type MicOwner =
  | "none"
  | "voice_nav"
  | "field_dictation"
  | "case_recorder"
  | "clarification_recorder";

export type MicAcquireResult =
  | { ok: true }
  | { ok: false; reason: string };

export interface MicCoordinator {
  getOwner(): MicOwner;
  subscribe(listener: (owner: MicOwner) => void): () => void;
  registerVoiceNavReleaser(releaser: (() => Promise<boolean>) | null): void;
  registerFieldDictationReleaser(releaser: (() => Promise<boolean>) | null): void;
  tryAcquireVoiceNav(): MicAcquireResult;
  acquireForFieldDictation(): Promise<MicAcquireResult>;
  acquireForRecorder(target: "case_recorder" | "clarification_recorder"): Promise<MicAcquireResult>;
  release(expectedOwner: MicOwner): void;
}

export function createMicCoordinator(): MicCoordinator {
  let owner: MicOwner = "none";
  let voiceNavReleaser: (() => Promise<boolean>) | null = null;
  let fieldDictationReleaser: (() => Promise<boolean>) | null = null;
  const listeners = new Set<(next: MicOwner) => void>();

  function setOwner(next: MicOwner) {
    if (owner === next) return;
    owner = next;
    for (const listener of listeners) {
      listener(owner);
    }
  }

  async function releaseVoiceNavIfActive(targetLabel: string): Promise<MicAcquireResult> {
    if (!voiceNavReleaser) {
      return {
        ok: false,
        reason: `Voice navigation could not confirm microphone release. Stop voice navigation manually before ${targetLabel}.`,
      };
    }
    let confirmedReleased = false;
    try {
      confirmedReleased = await voiceNavReleaser();
    } catch {
      confirmedReleased = false;
    }
    const currentOwner = owner as MicOwner;
    if (!confirmedReleased || currentOwner !== "none") {
      return {
        ok: false,
        reason: `Voice navigation did not confirm microphone release (SpeechRecognition end event missing). Stop voice navigation manually before ${targetLabel}.`,
      };
    }
    return { ok: true };
  }

  async function releaseFieldDictationIfActive(): Promise<MicAcquireResult> {
    if (!fieldDictationReleaser) {
      return {
        ok: false,
        reason:
          "Answer dictation is currently using the microphone. Stop dictation before starting voice recording.",
      };
    }
    let confirmedReleased = false;
    try {
      confirmedReleased = await fieldDictationReleaser();
    } catch {
      confirmedReleased = false;
    }
    const currentOwner = owner as MicOwner;
    if (!confirmedReleased || currentOwner !== "none") {
      return {
        ok: false,
        reason:
          "Answer dictation did not confirm microphone release. Stop dictation manually before recording.",
      };
    }
    return { ok: true };
  }

  return {
    getOwner() {
      return owner;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    registerVoiceNavReleaser(releaser) {
      voiceNavReleaser = releaser;
    },

    registerFieldDictationReleaser(releaser) {
      fieldDictationReleaser = releaser;
    },

    tryAcquireVoiceNav() {
      if (owner === "case_recorder" || owner === "clarification_recorder") {
        return {
          ok: false,
          reason:
            "Microphone is currently in use for voice recording. Stop recording before starting voice navigation.",
        };
      }
      if (owner === "field_dictation") {
        return {
          ok: false,
          reason:
            "Microphone is currently in use for missing-detail dictation. Finish or stop dictating before starting voice navigation.",
        };
      }
      setOwner("voice_nav");
      return { ok: true };
    },

    async acquireForFieldDictation() {
      if (owner === "case_recorder" || owner === "clarification_recorder") {
        return {
          ok: false,
          reason:
            "Microphone is currently in use for voice recording. Stop recording before dictating an answer, or type your answer manually.",
        };
      }

      if (owner === "field_dictation") {
        return { ok: true };
      }

      if (owner === "voice_nav") {
        const handoff = await releaseVoiceNavIfActive("dictating a case detail");
        if (!handoff.ok) return handoff;
      }

      setOwner("field_dictation");
      return { ok: true };
    },

    async acquireForRecorder(target) {
      if (owner === "case_recorder" || owner === "clarification_recorder") {
        if (owner === target) {
          return { ok: true };
        }
        return {
          ok: false,
          reason:
            "Another voice recording is currently active. Stop the other recording before starting a new one.",
        };
      }

      if (owner === "voice_nav") {
        const handoff = await releaseVoiceNavIfActive("recording, or attach an audio file");
        if (!handoff.ok) return handoff;
      }

      if (owner === "field_dictation") {
        const handoff = await releaseFieldDictationIfActive();
        if (!handoff.ok) return handoff;
      }

      setOwner(target);
      return { ok: true };
    },

    release(expectedOwner) {
      if (owner === expectedOwner) {
        setOwner("none");
      }
    },
  };
}
