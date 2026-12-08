// Icon picker for databases: many emoji in groups, plus "type or paste any emoji".
import { useState } from 'react';
import { Popover } from './ui';

export const EMOJI_GROUPS: { name: string; items: string }[] = [
  { name: 'Research', items: '📚 📖 📘 📗 📙 📕 📓 📔 📒 📑 🔖 📝 ✏️ 🖊️ 🖋️ 📄 📃 📜 🗂️ 📁 📂 🗃️ 🗄️ 📋 📌 📍 📎 🖇️ 🔍 🔎 💡 🎓 🏫 🏛️ 🧾 📰' },
  { name: 'Science', items: '🧪 🧫 🧬 🔬 🔭 ⚗️ 🧲 🧮 📐 📏 📊 📈 📉 🌡️ ⚛️ 🧠 🫀 🫁 🦴 🩺 🩻 💉 💊 🩹 🦠 🔋 🪫 ⚡ 💧 🌊 🔥 ❄️ ☢️ ☣️ 🌀' },
  { name: 'Tech', items: '🤖 🦾 🦿 ⚙️ 🛠️ 🔧 🔩 🪛 🔨 🧰 🖥️ 💻 ⌨️ 🖱️ 🖨️ 📱 📡 🛰️ 🚀 ✈️ 🚗 🏎️ 🚁 🛸 🎛️ 🕹️ 🎮 💾 💿 📀 🧯 🔌 🪐 🧑‍💻 👩‍🔬 🧑‍🔬' },
  { name: 'Nature', items: '🌍 🌎 🌏 🌱 🌿 🍀 🌳 🌲 🌵 🌸 🌻 🌼 🍁 🍄 🐚 🪨 🌙 ⭐ 🌟 ☀️ 🌈 ☁️ 🐝 🦋 🐞 🐢 🐙 🦉 🐬 🐳 🦊 🐼 🐧 🦄 🐉' },
  { name: 'Objects', items: '🎯 🏆 🥇 🎨 🎵 🎧 📷 🎥 🔑 🗝️ 🔒 🔓 🧭 ⏱️ ⏳ ⌛ 📅 🗓️ ⏰ 💰 💎 🎁 🎈 🧩 ♟️ 🎲 🪄 🔮 🧿 🪴 🏠 🏢 🏥 🏭 🗺️ 🧳' },
  { name: 'Symbols', items: '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 ✅ ☑️ ❗ ❓ ⚠️ 🚩 🏁 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🟥 🟧 🟨 🟩 🟦 🟪 ⬛ ⬜ 🔶 🔷 ➕ ♾️ 💯' },
  { name: 'Faces', items: '😀 😃 😄 😎 🤓 🧐 🤔 😴 🤯 🥳 😇 🙂 😺 👍 👏 🙌 💪 🤝 ✌️ 👀 🧑 👩 👨 🧒 👶 🧓 🙋 🫡 🏃 🧘' },
];

/** First emoji / character of what was typed or pasted (graphemes, so 👩‍🔬 stays whole). */
export function firstGrapheme(s: string): string {
  const t = s.trim();
  if (!t) return '';
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => { segment(s: string): Iterable<{ segment: string }> } }).Segmenter;
  if (Seg) for (const g of new Seg(undefined, { granularity: 'grapheme' }).segment(t)) return g.segment;
  return Array.from(t)[0] ?? '';
}

export function EmojiPicker({ value, onChange, label = 'Icon' }: { value: string; onChange: (icon: string) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState(0);
  const [typed, setTyped] = useState('');
  const pick = (e: string) => {
    if (!e) return;
    onChange(e);
    setOpen(false);
    setTyped('');
  };
  return (
    <Popover
      label={label}
      open={open}
      onOpenChange={setOpen}
      trigger={
        <button type="button" className="icon-pick icon-current" aria-label={`${label}: ${value}. Change`} title="Change icon">
          {value}
        </button>
      }
    >
      <div className="emoji-pick" data-testid="emoji-picker">
        <div className="emoji-tabs" role="tablist" aria-label="Emoji groups">
          {EMOJI_GROUPS.map((g, i) => (
            <button key={g.name} type="button" role="tab" aria-selected={group === i} className="chip" onClick={() => setGroup(i)}>
              {g.name}
            </button>
          ))}
        </div>
        <div className="emoji-grid" role="radiogroup" aria-label={EMOJI_GROUPS[group]!.name}>
          {EMOJI_GROUPS[group]!.items.split(' ').map(e => (
            <button key={e} type="button" role="radio" aria-checked={value === e} aria-label={e} className="emoji-cell" onClick={() => pick(e)}>
              {e}
            </button>
          ))}
        </div>
        <form
          className="emoji-any"
          onSubmit={e => {
            e.preventDefault();
            e.stopPropagation(); // the pop-up sits inside other forms (New database) in the React tree
            pick(firstGrapheme(typed));
          }}
        >
          <input className="input" aria-label="Type or paste any emoji" placeholder="Type or paste any emoji (Win + . / Ctrl+Cmd+Space)" value={typed} onChange={e => setTyped(e.target.value)} />
          <button type="submit" className="btn btn-secondary btn-sm" disabled={!firstGrapheme(typed)}>
            Use {firstGrapheme(typed)}
          </button>
        </form>
      </div>
    </Popover>
  );
}
