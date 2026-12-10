const glyph = {
  folio:'<path d="M6 3h8l4 4v14H6zM14 3v5h5M9 12h6m-6 4h6"/>',
  file:'<path d="M6 3h8l4 4v14H6zM14 3v5h5"/>',
  upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 15v5h16v-5"/>',
  download:'<path d="M12 4v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  moon:'<path d="M20 15A8 8 0 0 1 9 4a8.5 8.5 0 1 0 11 11z"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  minus:'<path d="M5 12h14"/>',
  left:'<path d="m15 5-7 7 7 7"/>',
  right:'<path d="m9 5 7 7-7 7"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  type:'<path d="M4 7V4h16v3M12 4v16m-4 0h8"/>',
  cursor:'<path d="m5 3 14 10-7 1-4 6z"/>',
  image:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1"/><path d="m4 18 6-6 4 4 3-3 4 5"/>',
  pen:'<path d="m4 20 1-5L16 4l4 4L9 19zM14 6l4 4"/>',
  highlight:'<path d="m4 20 4-4m-1-3 8-9 5 5-9 8zM3 21h13"/>',
  rect:'<rect x="4" y="5" width="16" height="14" rx="1"/>',
  circle:'<circle cx="12" cy="12" r="8"/>',
  note:'<path d="M4 4h16v11l-5 5H4zM15 20v-5h5M8 8h8m-8 4h5"/>',
  signature:'<path d="M3 18c6-4 12-16 11-14-4-3-8 10-6 13 2 2 4-5 6-5s-1 6 1 6c1 0 2-3 3-3l3 1M3 21h18"/>',
  search:'<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  scan:'<path d="M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4m-1-4h18"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  undo:'<path d="m8 5-5 5 5 5m-5-5h11a5 5 0 1 1 0 10"/>',
  redo:'<path d="m16 5 5 5-5 5m5-5H10a5 5 0 1 0 0 10"/>'
};
export function installIcons() {
  document.querySelectorAll('[data-icon]').forEach(el=>{
    el.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+glyph[el.dataset.icon]+'</svg>');
  });
}
