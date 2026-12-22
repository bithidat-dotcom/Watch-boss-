export type AuraRosterId = 'nahiyan' | 'tanvir' | 'choan' | 'jasper';

export type ActiveSkillId = 'football_kick' | 'rapid_tactical' | 'kinetic_dash' | 'madrid_surge';

export interface RosterSkillDef {
  id: ActiveSkillId;
  name: string;
  shortLabel: string;
  cooldownSec: number;
  description: string;
  accentHex: string;
}

export interface AuraRosterDef {
  id: AuraRosterId;
  name: string;
  role: string;
  outfitSummary: string;
  imagePath: string;
  defaultWeaponId: string | null; // null = unarmed (Choan)
  defaultWeaponLabel: string;
  netCharacter: 'eldreda' | 'soldier';
  speedBonus: number;
  skill: RosterSkillDef;
  palette: {
    primary: string;
    secondary: string;
    accent: string;
    aura: string;
  };
  stats: {
    attack: number;
    mobility: number;
    control: number;
  };
}

export const AURA_ROSTER: AuraRosterDef[] = [
  {
    id: 'jasper',
    name: 'Jasper',
    role: 'Flanker',
    outfitSummary: 'Real Madrid jersey · Sunglasses · Black cap · Cargo pants · P90',
    imagePath: '/assets/ui/char_jasper.png',
    defaultWeaponId: 'p90',
    defaultWeaponLabel: 'P90',
    netCharacter: 'soldier',
    speedBonus: 1.04,
    skill: {
      id: 'madrid_surge',
      name: 'Apex Focus',
      shortLabel: 'Focus',
      cooldownSec: 7,
      description: 'Locks movement speed high while firing close-range P90 bursts.',
      accentHex: '#ca8a04',
    },
    palette: {
      primary: '#ffffff',
      secondary: '#111827',
      accent: '#ca8a04',
      aura: 'rgba(202, 138, 4, 0.28)',
    },
    stats: {
      attack: 84,
      mobility: 91,
      control: 87,
    },
  },
  {
    id: 'nahiyan',
    name: 'Nahiyan',
    role: 'Striker',
    outfitSummary: 'White hoodie · Sunglasses · Black tee · AK-47 · Green-glow soccer ball',
    imagePath: '/assets/ui/char_nahiyan.png',
    defaultWeaponId: 'ak47_scoped',
    defaultWeaponLabel: 'AK-47',
    netCharacter: 'soldier',
    speedBonus: 1.0,
    skill: {
      id: 'football_kick',
      name: 'Green-Glow Football Kick',
      shortLabel: 'Kick',
      cooldownSec: 6,
      description: 'Launches a glowing emerald soccer ball that blasts targets on impact.',
      accentHex: '#16a34a',
    },
    palette: {
      primary: '#111827',
      secondary: '#1f2937',
      accent: '#16a34a',
      aura: 'rgba(22, 163, 74, 0.35)',
    },
    stats: {
      attack: 90,
      mobility: 84,
      control: 88,
    },
  },
  {
    id: 'choan',
    name: 'Choan',
    role: 'Runner',
    outfitSummary: 'Red/White/Black techwear · Crimson straps · Unarmed',
    imagePath: '/assets/ui/char_choan.png',
    defaultWeaponId: null,
    defaultWeaponLabel: 'Unarmed',
    netCharacter: 'eldreda',
    speedBonus: 1.12,
    skill: {
      id: 'kinetic_dash',
      name: 'Techwear Dash',
      shortLabel: 'Dash',
      cooldownSec: 5,
      description: 'High-speed forward burst with low stamina cost and evasive roll.',
      accentHex: '#ef4444',
    },
    palette: {
      primary: '#f8fafc',
      secondary: '#111827',
      accent: '#dc2626',
      aura: 'rgba(239, 68, 68, 0.26)',
    },
    stats: {
      attack: 68,
      mobility: 98,
      control: 85,
    },
  },
  {
    id: 'tanvir',
    name: 'Tanvir',
    role: 'Vanguard',
    outfitSummary: 'Red jacket · Black gloves · Tactical backpack · CAR-15',
    imagePath: '/assets/ui/char_tanvir.png',
    defaultWeaponId: 'car15',
    defaultWeaponLabel: 'CAR-15',
    netCharacter: 'soldier',
    speedBonus: 1.02,
    skill: {
      id: 'rapid_tactical',
      name: 'Tactical Surge',
      shortLabel: 'Surge',
      cooldownSec: 8,
      description: 'Short burst of tighter aim stability and faster reload speed.',
      accentHex: '#dc2626',
    },
    palette: {
      primary: '#dc2626',
      secondary: '#111827',
      accent: '#f8fafc',
      aura: 'rgba(220, 38, 38, 0.28)',
    },
    stats: {
      attack: 88,
      mobility: 86,
      control: 92,
    },
  },
];

export const AURA_ROSTER_BY_ID: Record<AuraRosterId, AuraRosterDef> = Object.fromEntries(
  AURA_ROSTER.map((r) => [r.id, r]),
) as Record<AuraRosterId, AuraRosterDef>;

export const DEFAULT_ROSTER_ID: AuraRosterId = 'jasper';
