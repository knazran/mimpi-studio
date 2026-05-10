'use client';

export default function TextBox({
  speaker,
  text,
  italic,
}: {
  speaker: string | null;
  text: string;
  italic: boolean;
}) {
  const textClass = `text-xl leading-relaxed text-white/90 ${italic ? 'italic' : ''}`;

  if (!speaker) {
    return (
      <div className="absolute inset-x-0 bottom-0 pointer-events-none">
        <div className="max-w-4xl mx-auto px-6 pb-8">
          <div className="rounded-lg bg-black/60 px-8 py-5 text-center">
            <p className={textClass}>{text}</p>
            <AdvanceHint />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="absolute inset-x-0 bottom-0 pointer-events-none">
      <div className="max-w-4xl mx-auto px-6 pb-8">
        {/* Nameplate — flush top-left, squared bottom connects to dialog box */}
        <div className="inline-block bg-indigo-600/90 px-4 py-1 rounded-t-lg text-white text-sm font-semibold tracking-wide">
          {speaker}
        </div>
        {/* Dialog box — top-left corner squared to connect to nameplate */}
        <div className="relative rounded-b-lg rounded-tr-lg border border-indigo-500/20 bg-indigo-950/85 px-6 py-4">
          {/* 1px gradient accent along the top edge */}
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-indigo-500/50 via-indigo-400/30 to-transparent" />
          <p className={textClass}>{text}</p>
          <AdvanceHint />
        </div>
      </div>
    </div>
  );
}

function AdvanceHint() {
  return (
    <p className="mt-2 text-right text-xs text-white/40 tracking-widest uppercase animate-bounce">
      ↓ &nbsp;Click or [Space]
    </p>
  );
}
