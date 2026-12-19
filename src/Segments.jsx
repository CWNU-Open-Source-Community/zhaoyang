import { useId, useRef } from 'react';

// Automatic activation: arrows select and focus the adjacent tab, while Tab
// moves into its content. Inactive panels retain IDs but render no children.
export default function Segments({ label, options, selected, onChange, children }) {
  const id = useId();
  const buttons = useRef([]);
  const move = (event, i) => {
    const next = { ArrowLeft: (i + options.length - 1) % options.length, ArrowRight: (i + 1) % options.length,
      Home: 0, End: options.length - 1 }[event.key];
    if (typeof next !== 'number' || event.altKey || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    onChange(options[next]);
    buttons.current[next]?.focus();
  };
  return <>
    <div className="segments" role="tablist" aria-label={label}>
      {options.map((option, i) => <button key={option} type="button" role="tab" id={id + '-tab-' + i}
        ref={el => { buttons.current[i] = el; }} aria-controls={id + '-panel-' + i}
        aria-selected={selected === option} tabIndex={selected === option ? 0 : -1}
        className={selected === option ? 'selected' : ''} onKeyDown={e => move(e, i)} onClick={() => onChange(option)}>{option}</button>)}
    </div>
    {options.map((option, i) => <div key={option} role="tabpanel" id={id + '-panel-' + i} aria-labelledby={id + '-tab-' + i}
      hidden={selected !== option} tabIndex={selected === option ? 0 : -1}>{selected === option && children}</div>)}
  </>;
}
