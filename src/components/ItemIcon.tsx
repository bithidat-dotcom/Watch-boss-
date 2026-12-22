interface ItemIconProps {
  icon: string;
  color?: string;
  size?: number;
}

export function ItemIcon({ icon, color = '#efe8d8', size = 22 }: ItemIconProps) {
  const stroke = '#101512';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      {icon === 'wood' && (
        <>
          <rect x="3" y="9" width="18" height="6" rx="2.5" fill={color} stroke={stroke} strokeWidth="1.6" />
          <ellipse cx="6" cy="12" rx="2.2" ry="3" fill="#c79b6c" stroke={stroke} strokeWidth="1.2" />
          <path d="M11 10.5h7M12 13.5h5" stroke="#5b3a20" strokeWidth="1.2" strokeLinecap="round" />
        </>
      )}
      {icon === 'stone' && (
        <path
          d="M5 16L3.5 11.5L8 6.5L15.5 6L20.5 11L18.5 17.5L11 19Z"
          fill={color}
          stroke={stroke}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      )}
      {icon === 'leaves' && (
        <>
          <path
            d="M19 5C12 5 6.5 9 5 17.5C13.5 16 18 11.5 19 5Z"
            fill={color}
            stroke={stroke}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M5 18L15 9" stroke="#2d4a26" strokeWidth="1.4" strokeLinecap="round" />
        </>
      )}
      {icon === 'fiber' && (
        <>
          <circle cx="12" cy="12" r="7" stroke={color} strokeWidth="3.2" />
          <circle cx="12" cy="12" r="7" stroke={stroke} strokeWidth="0.9" strokeDasharray="3 2" />
        </>
      )}
      {icon === 'scrap' && (
        <>
          <path d="M4 7L17 4L20 16L7 19Z" fill={color} stroke={stroke} strokeWidth="1.6" />
          <circle cx="8" cy="10" r="1.2" fill={stroke} />
          <circle cx="16" cy="13.5" r="1.2" fill={stroke} />
        </>
      )}
      {icon === 'berries' && (
        <>
          <path d="M8 9C9 6 12 4.5 16 5.5" stroke="#5f8f53" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="9" cy="14" r="3.4" fill={color} stroke={stroke} strokeWidth="1.4" />
          <circle cx="15" cy="14.5" r="3.4" fill={color} stroke={stroke} strokeWidth="1.4" />
          <circle cx="12" cy="10" r="3" fill={color} stroke={stroke} strokeWidth="1.4" />
        </>
      )}
      {(icon === 'raw_meat' || icon === 'cooked_meat') && (
        <>
          <path
            d="M6 12C6 7.5 10.5 5 15.5 6.5C19 7.6 20 12 18 15.5C15.5 19 8.5 18.5 6 15Z"
            fill={color}
            stroke={stroke}
            strokeWidth="1.6"
          />
          <circle cx="13.5" cy="11.5" r="2.1" fill={icon === 'raw_meat' ? '#f0e8da' : '#6c391c'} />
        </>
      )}
      {(icon === 'raw_fish' || icon === 'cooked_fish') && (
        <>
          <path
            d="M3 12C6 7 12.5 6.5 17 11L21 8V16L17 13C12.5 17.5 6 17 3 12Z"
            fill={color}
            stroke={stroke}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <circle cx="8" cy="11.2" r="1.2" fill={stroke} />
        </>
      )}
      {icon === 'water' && (
        <path
          d="M12 3.5C12 3.5 6 10.2 6 14.5C6 18 8.7 20.5 12 20.5C15.3 20.5 18 18 18 14.5C18 10.2 12 3.5 12 3.5Z"
          fill={color}
          stroke={stroke}
          strokeWidth="1.6"
        />
      )}
      {icon === 'bandage' && (
        <>
          <rect x="4" y="8" width="16" height="8" rx="2" fill={color} stroke={stroke} strokeWidth="1.5" />
          <path d="M12 9.5V14.5M9.5 12H14.5" stroke="#b83f4d" strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}
      {icon === 'axe' && (
        <>
          <path d="M6 19L16 8" stroke="#9c6c43" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M12 5L19 9L15.5 13L10.5 8Z" fill={color} stroke={stroke} strokeWidth="1.5" />
        </>
      )}
      {icon === 'pickaxe' && (
        <>
          <path d="M6 19L15 9" stroke="#9c6c43" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M9 5.5C13 4.8 17 6.8 19.5 10.5L17 11.5C15 8.8 12.2 7.5 9.2 7.8Z" fill={color} stroke={stroke} strokeWidth="1.4" />
        </>
      )}
      {icon === 'spear' && (
        <>
          <path d="M5 19L16 8" stroke="#9c6c43" strokeWidth="2.3" strokeLinecap="round" />
          <path d="M14.5 6.5L20 4L17.5 9.5Z" fill="#cfd6da" stroke={stroke} strokeWidth="1.4" />
        </>
      )}
      {icon === 'blade' && (
        <>
          <path d="M5 19L9 15" stroke="#6c4b30" strokeWidth="3" strokeLinecap="round" />
          <path d="M8 14L18.5 4.5L19.5 7.5L10.5 16.5Z" fill={color} stroke={stroke} strokeWidth="1.5" />
        </>
      )}
      {icon === 'cloak' && (
        <path
          d="M8 5L16 5L20 19L4 19Z"
          fill={color}
          stroke={stroke}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      )}
      {icon === 'pack' && (
        <>
          <rect x="6" y="7" width="12" height="13" rx="3" fill={color} stroke={stroke} strokeWidth="1.6" />
          <path d="M9 7V5C9 4 15 4 15 5V7" stroke={stroke} strokeWidth="1.6" />
          <rect x="8.5" y="12.5" width="7" height="4" rx="1" fill="#c4aa74" stroke={stroke} strokeWidth="1.2" />
        </>
      )}
      {icon === 'campfire' && (
        <>
          <path d="M5 18L19 15M5 15L19 18" stroke="#8b5e36" strokeWidth="2.2" strokeLinecap="round" />
          <path
            d="M12 4C14.8 7.5 16.5 9.8 16.5 12.5C16.5 15 14.5 17 12 17C9.5 17 7.5 15 7.5 12.5C7.5 10.2 9.4 7.7 12 4Z"
            fill={color}
            stroke={stroke}
            strokeWidth="1.4"
          />
          <path d="M12 9.5C13.4 11.2 14 12.2 14 13.4C14 14.6 13.1 15.5 12 15.5C10.9 15.5 10 14.6 10 13.4C10 12.2 10.7 11.2 12 9.5Z" fill="#ffd166" />
        </>
      )}
      {icon === 'floor' && (
        <path d="M4 12L12 8L20 12L12 16Z" fill={color} stroke={stroke} strokeWidth="1.6" strokeLinejoin="round" />
      )}
      {icon === 'wall' && (
        <>
          <rect x="4" y="6" width="16" height="12" rx="1" fill={color} stroke={stroke} strokeWidth="1.6" />
          <path d="M4 10H20M4 14H20M12 6V18" stroke="#5b3a20" strokeWidth="1.3" />
        </>
      )}
      {icon === 'doorway' && (
        <>
          <rect x="5" y="4" width="14" height="16" fill={color} stroke={stroke} strokeWidth="1.6" />
          <rect x="9" y="8" width="6" height="12" fill="#5b3a20" stroke={stroke} strokeWidth="1.2" />
          <circle cx="13.5" cy="14" r="1" fill="#d99b43" />
        </>
      )}
      {icon === 'roof' && (
        <path d="M3 15L12 6L21 15L18.5 17.5L12 11L5.5 17.5Z" fill={color} stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" />
      )}
      {icon === 'storage' && (
        <>
          <rect x="4" y="7" width="16" height="12" rx="1.5" fill={color} stroke={stroke} strokeWidth="1.6" />
          <path d="M4 11H20" stroke={stroke} strokeWidth="1.6" />
          <rect x="10.5" y="9.5" width="3" height="3.5" fill="#d99b43" stroke={stroke} strokeWidth="1.1" />
        </>
      )}
      {icon === 'relay' && (
        <>
          <rect x="7" y="9" width="10" height="10" rx="1.5" fill="#6b7a82" stroke={stroke} strokeWidth="1.6" />
          <path d="M12 9V4M8 5.5C9.2 4 14.8 4 16 5.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="12" cy="14" r="2" fill={color} />
        </>
      )}
      {icon === 'shard' && (
        <path d="M12 3L17.5 10.5L12 21L6.5 10.5Z" fill={color} stroke={stroke} strokeWidth="1.6" strokeLinejoin="round" />
      )}
      {icon === 'shelter' && (
        <>
          <path d="M3 11L12 4L21 11V20H3V11Z" fill={color} stroke={stroke} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M2 11.5L12 3.5L22 11.5" stroke="#5b3a20" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="9.5" y="13" width="5" height="7" fill="#3a291a" stroke={stroke} strokeWidth="1.2" />
        </>
      )}
    </svg>
  );
}
