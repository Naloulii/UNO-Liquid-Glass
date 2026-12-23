// Apple Liquid Glass UNO card HTML/SVG renderer.

function cornerText(value) {
  if (value === "skip") return "⊘";
  if (value === "skipAll") return "⊘⊘";
  if (value === "discardAll") return "ALL";
  if (value === "reverse") return "⇄";
  if (value === "draw2") return "+2";
  if (value === "draw4") return "+4";
  if (value === "wild") return "✦";
  if (value === "wild4") return "+4";
  if (value === "wildRev4") return "⇄4";
  if (value === "wild6") return "+6";
  if (value === "wild10") return "+10";
  if (value === "wildRoulette") return "◎";
  return value;
}

function centerArtwork(card) {
  if (card.value === "skip") {
    return `<svg class="uno-glyph" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" stroke-width="8"/>
      <line x1="16" y1="48" x2="48" y2="16" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>
    </svg>`;
  }
  if (card.value === "reverse") {
    return `<svg class="uno-glyph" viewBox="0 0 64 64" aria-hidden="true">
      <path d="M16 23h28l-7-7m7 7-7 7" fill="none" stroke="currentColor" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M48 41H20l7-7m-7 7 7 7" fill="none" stroke="currentColor" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
  }
  if (card.value === "draw2") {
    return `<div class="uno-stack-icon">
      <span class="mini-card mc-back"></span>
      <span class="mini-card mc-front">+2</span>
    </div>`;
  }
  if (card.value === "draw4") {
    return `<div class="uno-stack-icon">
      <span class="mini-card mc-back" style="transform:translate(-6px,-2px) rotate(-18deg);"></span>
      <span class="mini-card mc-front" style="transform:translate(2px,4px) rotate(10deg);">+4</span>
    </div>`;
  }
  if (card.value === "skipAll") {
    return `<div class="uno-nm-badge">⊘⊘</div>`;
  }
  if (card.value === "discardAll") {
    return `<div class="uno-nm-badge">ALL</div>`;
  }
  if (card.value === "wild6" || card.value === "wild10" || card.value === "wildRev4" || card.value === "wildRoulette") {
    const lbl = card.value === "wild6" ? "+6" : card.value === "wild10" ? "+10" : card.value === "wildRev4" ? "⇄+4" : "◎";
    return `<div class="uno-wild-wheel nm-wheel" aria-hidden="true">
      <span class="q q-red"></span>
      <span class="q q-blue"></span>
      <span class="q q-yellow"></span>
      <span class="q q-green"></span>
      <span class="wc-label nm-lbl">${lbl}</span>
    </div>`;
  }
  if (card.value === "wild") {
    return `<div class="uno-wild-wheel" aria-hidden="true">
      <span class="q q-red"></span>
      <span class="q q-blue"></span>
      <span class="q q-yellow"></span>
      <span class="q q-green"></span>
    </div>`;
  }
  if (card.value === "wild4") {
    return `<div class="uno-wild4-fan" aria-hidden="true">
      <span class="wc wc-green"></span>
      <span class="wc wc-blue"></span>
      <span class="wc wc-yellow"></span>
      <span class="wc wc-red"></span>
      <span class="wc-label">+4</span>
    </div>`;
  }
  return `<span class="uno-digit">${card.value}</span>`;
}

export function renderCardHTML(card, { playable = false, dimmed = false, isBack = false, extraClass = "" } = {}) {
  if (isBack || !card) {
    return `
      <div class="uno-card card-back ${extraClass}">
        <div class="uno-card-inner">
          <div class="uno-card-sheen"></div>
          <div class="uno-back-oval">
            <span class="uno-back-logo">UNO</span>
          </div>
        </div>
      </div>`;
  }

  const corner = cornerText(card.value);
  const colorClass = `card-${card.color}`;
  const stateClass = playable ? "is-playable" : dimmed ? "is-dimmed" : "";

  return `
    <div class="uno-card ${colorClass} ${stateClass} ${extraClass}" data-card-id="${card.id}" data-color="${card.color}" data-value="${card.value}">
      <div class="uno-card-inner">
        <div class="uno-card-sheen"></div>
        <span class="uno-corner top-left">${corner}</span>
        <div class="uno-oval">
          ${centerArtwork(card)}
        </div>
        <span class="uno-corner bottom-right">${corner}</span>
      </div>
    </div>`;
}
