import { useEffect, useRef, useState } from "react";

import { challengeLink } from "../practice/challenge";
import { pacePoints } from "../practice/runDetail";
import { Logo } from "../../ui/Logo";
import { stemPath } from "../../ui/stems";
import { drawShareImage } from "./shareImage";
import type { Prompt, TypingResult } from "./types";

interface ShareViewProps {
  result: TypingResult;
  test: string;
  best: number | null;
  prompt: Prompt;
  canChallenge: boolean;
  onBack: () => void;
}

export function ShareView({
  result,
  test,
  best,
  prompt,
  canChallenge,
  onBack,
}: ShareViewProps) {
  const [note, setNote] = useState("");
  const titleRef = useRef<HTMLHeadingElement>(null);
  const points = pacePoints(result.paceBuckets);
  const step = 520 / Math.max(1, points.length);
  const top = Math.max(20, best ?? 0, ...points.map(({ wpm }) => wpm)) * 1.08;
  const link = challengeLink(window.location.origin, result, prompt);

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
  }, []);

  const download = async () => {
    try {
      const url = URL.createObjectURL(await drawShareImage(result, test, best));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `typethock-${String(Math.round(result.wpm))}-wpm.png`;
      anchor.click();
      window.setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1_000);
      setNote("Picture downloaded.");
    } catch {
      setNote("This browser could not make the picture.");
    }
  };
  const copyPicture = async () => {
    try {
      // Safari needs the promise itself, inside the click.
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": drawShareImage(result, test, best) }),
      ]);
      setNote("Picture copied. Paste it anywhere.");
    } catch {
      setNote("This browser cannot copy pictures. Download it instead.");
    }
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setNote("Link copied. Send it to a friend.");
    } catch {
      setNote(`Copy this link: ${link}`);
    }
  };

  return (
    <div
      className="share"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onBack();
        }
      }}
    >
      <div className="share-card" data-theme="forest">
        <span className="logo">
          <Logo />
        </span>
        <p className="score">{Math.round(result.wpm)}</p>
        <p className="soft">
          words per minute, {result.accuracy.toFixed(1)}% accurate
          <br />
          {test}
        </p>
        <svg className="stems" aria-hidden="true" viewBox="0 0 520 92">
          <path className="stems-base" d="M0 90H520" />
          {best === null ? null : (
            <path
              className="stems-best"
              d={`M0 ${(90 - (best / top) * 86).toFixed(1)}H520`}
            />
          )}
          {points.map(({ wpm }, index) => (
            <path
              key={index}
              className={
                best === null || wpm >= best ? "stems-above" : "stems-below"
              }
              d={stemPath(
                step * (index + 0.5),
                90 - (wpm / top) * 86,
                90,
                Math.min(26, step * 0.72),
              )}
            />
          ))}
        </svg>
      </div>
      <div>
        <h1 ref={titleRef} tabIndex={-1}>
          Share this run
        </h1>
        <p className="soft">
          The picture shows your score, never what you typed in your own text.
          Nothing is posted for you.
        </p>
        <div className="share-actions">
          <button
            type="button"
            className="button button--main"
            onClick={() => void copyPicture()}
          >
            copy picture
          </button>
          <button
            type="button"
            className="button"
            onClick={() => void download()}
          >
            download picture
          </button>
        </div>
        {canChallenge ? (
          <>
            <h2>Challenge a friend</h2>
            <p className="soft">
              They get the same words and your score to beat. Only people with
              the link see it.
            </p>
            <button
              type="button"
              className="button"
              onClick={() => void copyLink()}
            >
              copy link
            </button>
          </>
        ) : null}
        <p className="share-note" role="status">
          {note}
        </p>
        <button type="button" className="text-button" onClick={onBack}>
          Back to your result
        </button>
      </div>
    </div>
  );
}
