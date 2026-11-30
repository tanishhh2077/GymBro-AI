/** Original equipment illustration. Decorative, never a workout measurement. */
export function TrainingGraphic() {
  return <svg className="training-graphic" viewBox="0 0 260 190" fill="none" aria-hidden="true" focusable="false">
    <g transform="translate(122 99) rotate(-24)">
      <path d="M-104 1H109" stroke="#102b69" strokeWidth="18" strokeLinecap="round" />
      <path d="M-104 -3H109" stroke="#c6d8ff" strokeWidth="11" strokeLinecap="round" />
      {[-84, -76, -68, -60, -52, -44].map(x => <path key={x} d={`M${x} -8v11`} stroke="#7798d9" strokeWidth="1.4" />)}
      <rect x="-24" y="-25" width="12" height="48" rx="4" fill="#102b69" stroke="#9bbaff" strokeWidth="2" />
      <path d="M21 -61H43C68 -61 87 -33 87 0S68 61 43 61H21z" fill="#102b69" stroke="#94b6ff" strokeWidth="2" />
      <ellipse cx="21" rx="43" ry="61" fill="#1c3c83" stroke="#dce7ff" strokeWidth="2.5" />
      <ellipse cx="21" rx="34" ry="51" stroke="#8daee8" strokeWidth="1.5" />
      <ellipse cx="21" rx="25" ry="40" fill="#294f9c" stroke="#527cc6" strokeWidth="1.5" />
      <ellipse cx="21" rx="9" ry="14" fill="#102b69" stroke="#dce7ff" strokeWidth="3" />
      <path d="M12 -35l18 0M12 35h18M-5 -14v28M47 -14v28" stroke="#a6c4fa" strokeWidth="3" strokeLinecap="round" />
      <path d="M21 0h89" stroke="#c6d8ff" strokeWidth="11" strokeLinecap="round" />
      <path d="M61 -5v10M68 -5v10M75 -5v10M82 -5v10M89 -5v10" stroke="#7798d9" strokeWidth="1.5" />
      <rect x="55" y="-15" width="9" height="30" rx="3" fill="#e3aa7a" stroke="#ffe2c8" strokeWidth="1.5" />
    </g>
    <path d="M158 163h59" stroke="#93b7ff" strokeOpacity=".4" strokeWidth="2" strokeLinecap="round" />
  </svg>;
}

export function DirectionIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
    <path d="m9 5 7 7-7 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

export function AngleReviewIcon() {
  return <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true" focusable="false">
    <path d="M4 11V5h6m12 0h6v6M4 22v6h6m12 0h6v-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <path d="m10 12 5 9 8-8M15 21h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="15" cy="21" r="2" fill="currentColor" />
  </svg>;
}
