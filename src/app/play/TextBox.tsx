'use client';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

export type TextBoxHandle = { isDone: boolean; skipToEnd: () => void };

const PROSE: React.CSSProperties = {
  fontFamily: 'var(--font-cormorant), "Cormorant Garamond", Georgia, serif',
  color: 'rgba(255, 255, 255, 0.97)',
};

const SPEAKER: React.CSSProperties = {
  fontFamily: 'var(--font-cormorant), "Cormorant Garamond", Georgia, serif',
  color: '#ffffff',
  fontSize: '1rem',
  fontWeight: 600,
  letterSpacing: '0.05em',
};

const DIALOG_BOX = 'bg-gradient-to-t from-black/90 to-black/65 border border-white/10 backdrop-blur-sm';

const TextBox = forwardRef<TextBoxHandle, {
  speaker: string | null;
  text: string;
  italic: boolean;
}>(function TextBox({ speaker, text, italic }, ref) {
  const [displayed, setDisplayed] = useState('');
  const [isDone, setIsDone] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const skipToEnd = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setDisplayed(text);
    setIsDone(true);
  };

  useImperativeHandle(ref, () => ({ isDone, skipToEnd }), [isDone, text]);

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    setDisplayed('');
    setIsDone(false);
    if (!text) return;
    let i = 0;
    timerRef.current = setInterval(() => {
      i++;
      setDisplayed(text.slice(0, i));
      if (i >= text.length) {
        if (timerRef.current) clearInterval(timerRef.current);
        setIsDone(true);
      }
    }, 25);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [text]);

  const textStyle: React.CSSProperties = {
    ...PROSE,
    fontSize: '1.25rem',
    lineHeight: 1.85,
    fontStyle: italic ? 'italic' : 'normal',
  };

  if (!speaker) {
    return (
      <div className="absolute inset-x-0 bottom-0 pointer-events-none">
        <div className="mx-auto max-w-5xl px-8 pb-10">
          <div className={`${DIALOG_BOX} px-10 py-8 text-center`}>
            <p style={textStyle}>{displayed}</p>
            {isDone && <AdvanceHint />}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="absolute inset-x-0 bottom-0 pointer-events-none">
      <div className="mx-auto max-w-5xl px-8 pb-10">
        {/* Speaker nameplate */}
        <div className="inline-block border border-b-0 border-white/20 bg-black/85 px-6 py-2 backdrop-blur-sm">
          <span style={SPEAKER}>{speaker}</span>
        </div>
        {/* Dialog box */}
        <div className={`${DIALOG_BOX} px-10 py-8`}>
          <p style={textStyle}>{displayed}</p>
          {isDone && <AdvanceHint />}
        </div>
      </div>
    </div>
  );
});

export default TextBox;

function AdvanceHint() {
  return (
    <div className="mt-4 flex justify-end">
      <span
        style={{
          color: 'rgba(255,255,255,0.4)',
          fontSize: '0.7rem',
          animation: 'vn-advance-pulse 1.4s ease-in-out infinite',
          display: 'inline-block',
        }}
      >
        ▼
      </span>
    </div>
  );
}
