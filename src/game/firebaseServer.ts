import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, type User } from '../firebase';
import type {
  MapMode,
  MatchPhase,
  PlayerProfileSummary,
  RoomFullSnapshot,
  RoomPlayerMeta,
  RoomSummary,
  ServerType,
} from './netTypes';
import { AURA_ROSTER_BY_ID, DEFAULT_ROSTER_ID, type AuraRosterId } from './roster';
import { WEAPON_BY_ID } from './weapons';

export interface FirebaseProfileDoc {
  uid: string;
  playerId: string;
  username: string;
  usernameLower: string;
  usernameLocked: boolean;
  online: boolean;
  roomCode: string;
  roomName: string;
  wins: number;
  kills: number;
  matchesPlayed: number;
}

export interface FirebaseRoomDoc {
  id: string;
  code: string;
  name: string;
  hostUid: string;
  hostName: string;
  serverType: ServerType;
  hasPassword: boolean;
  passwordTag: string;
  mode: MapMode;
  maxPlayers: number;
  playerCount: number;
  phase: MatchPhase;
  winnerName: string;
}

export interface FirebaseMemberDoc {
  uid: string;
  roomId: string;
  playerId: string;
  name: string;
  ready: boolean;
  isHost: boolean;
  rosterId: AuraRosterId;
  character: 'eldreda' | 'soldier';
  weaponId: string;
}

function sanitizeUsername(raw: string, fallback = 'Survivor'): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9_ -]/g, '')
    .trim()
    .slice(0, 18);
  return cleaned.length >= 2 ? cleaned : fallback;
}

function sanitizeRoomName(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[<>"'`\x00-\x1f]/g, '').trim().slice(0, 28);
  return cleaned.length >= 1 ? cleaned : fallback;
}

function sanitizeWeaponId(raw: string | undefined, rosterId: AuraRosterId): string {
  if (raw && WEAPON_BY_ID[raw] && /^[a-zA-Z0-9_-]{1,32}$/.test(raw)) {
    return raw;
  }
  return AURA_ROSTER_BY_ID[rosterId].defaultWeaponId ?? '';
}

function validateRoster(raw: string | undefined): AuraRosterId {
  if (raw && raw in AURA_ROSTER_BY_ID) return raw as AuraRosterId;
  return DEFAULT_ROSTER_ID;
}

function generatePlayerTag(uid: string): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    const code = uid.charCodeAt(i % Math.max(1, uid.length)) + i * 7;
    suffix += chars[code % chars.length];
  }
  return `WZ-${suffix}`;
}

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[buf[i] % chars.length];
  return out;
}

function makeRoomId(): string {
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  return 'r_' + Array.from(buf).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(input: string): Promise<string> {
  const enc = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function makePasswordHashes(code: string, password: string): Promise<{ lockHash: string; tagHash: string }> {
  const clean = password.trim().slice(0, 24);
  if (!clean) return { lockHash: '', tagHash: '' };
  const lockHash = await sha256Hex(`lock:${code}:${clean}`);
  const tagHash = (await sha256Hex(`tag:${code}:${clean}`)).slice(0, 16);
  return { lockHash, tagHash };
}

export async function ensureUserAccountAndProfile(
  user: User,
  localUsername?: string,
  localPlayerId?: string,
): Promise<FirebaseProfileDoc> {
  const accountPath = `users/${user.uid}/private/account`;
  const profilePath = `profiles/${user.uid}`;

  // 1. Ensure strictly isolated private PII account doc
  const accRef = doc(db, 'users', user.uid, 'private', 'account');
  try {
    const accSnap = await getDoc(accRef);
    const email = (user.email ?? 'player@aura.local').slice(0, 120);
    if (!accSnap.exists()) {
      await setDoc(accRef, {
        uid: user.uid,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(accRef, {
        email,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, accountPath);
  }

  // 2. Ensure public non-PII player profile doc
  const profRef = doc(db, 'profiles', user.uid);
  try {
    const snap = await getDoc(profRef);
    if (snap.exists()) {
      const d = snap.data() as FirebaseProfileDoc;
      if (!d.online || d.roomCode !== '' || d.roomName !== '') {
        await updateDoc(profRef, {
          online: true,
          updatedAt: serverTimestamp(),
        });
      }
      return { ...d, online: true };
    }

    const validPid =
      localPlayerId && /^WZ-[A-Z0-9]{4,10}$/.test(localPlayerId.trim().toUpperCase())
        ? localPlayerId.trim().toUpperCase()
        : generatePlayerTag(user.uid);
    const initialName = sanitizeUsername(
      localUsername || user.displayName || 'Survivor',
      'Survivor',
    );
    const locked = Boolean(localUsername && localUsername.trim().length >= 2);

    const payload = {
      uid: user.uid,
      playerId: validPid,
      username: initialName,
      usernameLower: initialName.toLowerCase(),
      usernameLocked: locked,
      online: true,
      roomCode: '',
      roomName: '',
      wins: 0,
      kills: 0,
      matchesPlayed: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(profRef, payload);
    return {
      uid: user.uid,
      playerId: validPid,
      username: initialName,
      usernameLower: initialName.toLowerCase(),
      usernameLocked: locked,
      online: true,
      roomCode: '',
      roomName: '',
      wins: 0,
      kills: 0,
      matchesPlayed: 0,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, profilePath);
  }
}

export async function lockProfileUsername(user: User, rawUsername: string): Promise<string> {
  const clean = sanitizeUsername(rawUsername, '');
  if (clean.length < 2) {
    throw new Error('Username must be at least 2 letters or numbers.');
  }
  const path = `profiles/${user.uid}`;
  try {
    await updateDoc(doc(db, 'profiles', user.uid), {
      username: clean,
      usernameLower: clean.toLowerCase(),
      usernameLocked: true,
      updatedAt: serverTimestamp(),
    });
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function searchFirebaseProfiles(queryStr: string): Promise<PlayerProfileSummary[]> {
  const qRaw = queryStr.trim();
  if (!qRaw) return [];
  const path = 'profiles';
  try {
    const lower = qRaw.toLowerCase();
    const upper = qRaw.toUpperCase();
    const snap = await getDocs(
      query(
        collection(db, 'profiles'),
        where('usernameLower', '>=', lower),
        where('usernameLower', '<=', `${lower}\uf8ff`),
        limit(16),
      ),
    );
    const results: PlayerProfileSummary[] = [];
    const seen = new Set<string>();
    snap.forEach((d) => {
      const p = d.data() as FirebaseProfileDoc;
      seen.add(p.playerId);
      results.push({
        playerId: p.playerId,
        username: p.username,
        online: Boolean(p.online),
        roomCode: p.roomCode || null,
        roomName: p.roomName || null,
      });
    });

    if (upper.startsWith('WZ-') && results.length < 16) {
      const idSnap = await getDocs(
        query(collection(db, 'profiles'), where('playerId', '==', upper), limit(4)),
      );
      idSnap.forEach((d) => {
        const p = d.data() as FirebaseProfileDoc;
        if (!seen.has(p.playerId)) {
          results.push({
            playerId: p.playerId,
            username: p.username,
            online: Boolean(p.online),
            roomCode: p.roomCode || null,
            roomName: p.roomName || null,
          });
        }
      });
    }
    return results;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeActiveRooms(
  onUpdate: (rooms: RoomSummary[]) => void,
): Unsubscribe {
  const path = 'rooms';
  const q = query(
    collection(db, 'rooms'),
    where('phase', 'in', ['lobby', 'playing']),
    limit(30),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: RoomSummary[] = [];
      snapshot.forEach((d) => {
        const r = d.data() as FirebaseRoomDoc;
        list.push({
          id: r.id,
          code: r.code,
          name: r.name,
          hostName: r.hostName,
          players: r.playerCount,
          maxPlayers: r.maxPlayers,
          botsCount: 0,
          serverType: r.serverType,
          hasPassword: Boolean(r.hasPassword),
          phase: r.phase,
          mode: r.mode,
        });
      });
      list.sort((a, b) => (a.phase === 'lobby' ? -1 : 1) - (b.phase === 'lobby' ? -1 : 1));
      onUpdate(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeRoomSession(
  roomId: string,
  onRoomSnapshot: (room: FirebaseRoomDoc | null, members: FirebaseMemberDoc[]) => void,
): () => void {
  let latestRoom: FirebaseRoomDoc | null = null;
  let latestMembers: FirebaseMemberDoc[] = [];

  const emit = () => onRoomSnapshot(latestRoom, latestMembers);

  const roomPath = `rooms/${roomId}`;
  const unsubRoom = onSnapshot(
    doc(db, 'rooms', roomId),
    (snap) => {
      latestRoom = snap.exists() ? (snap.data() as FirebaseRoomDoc) : null;
      emit();
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, roomPath);
    },
  );

  const membersPath = `rooms/${roomId}/members`;
  const unsubMembers = onSnapshot(
    query(collection(db, 'rooms', roomId, 'members'), limit(100)),
    (snap) => {
      const next: FirebaseMemberDoc[] = [];
      snap.forEach((d) => {
        next.push(d.data() as FirebaseMemberDoc);
      });
      next.sort((a, b) => (a.isHost ? -1 : 1) - (b.isHost ? -1 : 1));
      latestMembers = next;
      emit();
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, membersPath);
    },
  );

  return () => {
    unsubRoom();
    unsubMembers();
  };
}

export function toRoomFullSnapshot(
  room: FirebaseRoomDoc,
  members: FirebaseMemberDoc[],
): RoomFullSnapshot {
  const players: RoomPlayerMeta[] = members.map((m) => ({
    id: m.uid,
    playerId: m.playerId,
    name: m.name,
    ready: m.ready,
    isHost: m.isHost,
    character: m.character,
    rosterId: m.rosterId,
    weaponId: m.weaponId,
    kills: 0,
    alive: true,
  }));
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    serverType: room.serverType,
    hasPassword: room.hasPassword,
    phase: room.phase,
    mode: room.mode,
    maxPlayers: room.maxPlayers,
    botsCount: 0,
    hostId: room.hostUid,
    players,
    winnerId: room.winnerName ? room.hostUid : null,
    winnerName: room.winnerName || null,
    zone: {
      enabled: room.mode === 'islands_br',
      phase: 1,
      centerX: 0,
      centerZ: 0,
      currentRadius: room.mode === 'islands_br' ? 590 : 860,
      targetCenterX: 0,
      targetCenterZ: 0,
      targetRadius: room.mode === 'islands_br' ? 410 : 860,
      timeRemainingSec: room.mode === 'islands_br' ? 40 : 999,
      shrinking: false,
      damagePerSec: room.mode === 'islands_br' ? 2 : 0,
    },
    aliveCount: players.length || room.playerCount,
    totalCombatants: players.length || room.playerCount,
  };
}

export async function createFirebaseRoom(
  user: User,
  profile: FirebaseProfileDoc,
  opts: {
    name: string;
    playerName: string;
    maxPlayers: number;
    serverType: ServerType;
    password?: string;
    mode: MapMode;
    rosterId: AuraRosterId;
    weaponId: string;
  },
): Promise<{ roomId: string; code: string; name: string; maxPlayers: number; serverType: ServerType; mode: MapMode; hasPassword: boolean }> {
  const roomId = makeRoomId();
  const code = makeRoomCode();
  const serverType: ServerType = opts.serverType === 'private' ? 'private' : 'public';
  const name = sanitizeRoomName(
    opts.name,
    serverType === 'private' ? 'Private Room' : 'Public BR Server',
  );
  const hostName = sanitizeUsername(opts.playerName || profile.username, profile.username);
  const maxAllowed = serverType === 'public' ? 100 : 16;
  const maxPlayers = Math.max(2, Math.min(maxAllowed, Math.round(opts.maxPlayers)));
  const cleanPw = serverType === 'private' && opts.password ? opts.password.trim().slice(0, 24) : '';
  const hasPassword = cleanPw.length > 0;
  const { lockHash, tagHash } = await makePasswordHashes(code, cleanPw);
  const rosterId = validateRoster(opts.rosterId);
  const character = AURA_ROSTER_BY_ID[rosterId].netCharacter;
  const weaponId = sanitizeWeaponId(opts.weaponId, rosterId);

  const batch = writeBatch(db);
  batch.set(doc(db, 'rooms', roomId), {
    id: roomId,
    code,
    name,
    hostUid: user.uid,
    hostName,
    serverType,
    hasPassword,
    passwordTag: tagHash,
    mode: opts.mode,
    maxPlayers,
    playerCount: 1,
    phase: 'lobby',
    winnerName: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (hasPassword) {
    batch.set(doc(db, 'rooms', roomId, 'secrets', 'lock'), {
      roomId,
      hostUid: user.uid,
      passwordHash: lockHash,
      createdAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'rooms', roomId, 'members', user.uid), {
    uid: user.uid,
    roomId,
    playerId: profile.playerId,
    name: hostName,
    ready: true,
    isHost: true,
    rosterId,
    character,
    weaponId,
    authProof: lockHash,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'profiles', user.uid), {
    online: true,
    roomCode: code,
    roomName: name,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { roomId, code, name, maxPlayers, serverType, mode: opts.mode, hasPassword };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rooms/${roomId}`);
  }
}

export async function joinFirebaseRoom(
  user: User,
  profile: FirebaseProfileDoc,
  roomIdOrCode: string,
  opts: {
    playerName: string;
    password?: string;
    rosterId: AuraRosterId;
    weaponId: string;
  },
): Promise<FirebaseRoomDoc> {
  const key = roomIdOrCode.trim();
  if (!key) throw new Error('Enter a server room code or pick a server.');

  let roomSnap;
  try {
    const direct = await getDoc(doc(db, 'rooms', key));
    if (direct.exists()) {
      roomSnap = direct;
    } else {
      const codeSnap = await getDocs(
        query(
          collection(db, 'rooms'),
          where('code', '==', key.toUpperCase()),
          where('phase', 'in', ['lobby', 'playing']),
          limit(1),
        ),
      );
      roomSnap = codeSnap.docs[0];
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `rooms/${key}`);
  }

  if (!roomSnap || !roomSnap.exists()) {
    throw new Error('Server not found. Check the code or live server list.');
  }

  const roomData = roomSnap.data() as FirebaseRoomDoc;
  if (roomData.phase === 'ended') {
    throw new Error('That server match has already ended.');
  }
  if (roomData.phase !== 'lobby' && roomData.mode === 'islands_br') {
    throw new Error('That Battle Royale match already started.');
  }

  const { lockHash, tagHash } = await makePasswordHashes(roomData.code, opts.password ?? '');
  if (roomData.hasPassword && roomData.hostUid !== user.uid) {
    if (!opts.password?.trim()) {
      throw new Error('Password required for this Private Server.');
    }
    if (tagHash !== roomData.passwordTag) {
      throw new Error('Wrong server password.');
    }
  }

  const rosterId = validateRoster(opts.rosterId);
  const character = AURA_ROSTER_BY_ID[rosterId].netCharacter;
  const weaponId = sanitizeWeaponId(opts.weaponId, rosterId);
  const memberName = sanitizeUsername(opts.playerName || profile.username, profile.username);

  const roomRef = doc(db, 'rooms', roomData.id);
  const memberRef = doc(db, 'rooms', roomData.id, 'members', user.uid);
  const profileRef = doc(db, 'profiles', user.uid);

  try {
    await runTransaction(db, async (tx) => {
      const rSnap = await tx.get(roomRef);
      if (!rSnap.exists()) throw new Error('Server no longer exists.');
      const latest = rSnap.data() as FirebaseRoomDoc;
      if (latest.phase === 'ended') throw new Error('Match already ended.');
      if (latest.phase !== 'lobby' && latest.mode === 'islands_br') {
        throw new Error('Battle Royale match already started.');
      }
      const existingMember = await tx.get(memberRef);
      if (!existingMember.exists()) {
        if (latest.playerCount >= latest.maxPlayers) {
          throw new Error('Server is full.');
        }
        tx.set(memberRef, {
          uid: user.uid,
          roomId: latest.id,
          playerId: profile.playerId,
          name: memberName,
          ready: true,
          isHost: latest.hostUid === user.uid,
          rosterId,
          character,
          weaponId,
          authProof: latest.hasPassword ? lockHash : '',
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        tx.update(roomRef, {
          playerCount: latest.playerCount + 1,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(memberRef, {
          rosterId,
          character,
          weaponId,
          name: memberName,
          updatedAt: serverTimestamp(),
        });
      }
      tx.update(profileRef, {
        online: true,
        roomCode: latest.code,
        roomName: latest.name,
        updatedAt: serverTimestamp(),
      });
    });
    return roomData;
  } catch (err) {
    if (
      err instanceof Error &&
      [
        'Server no longer exists.',
        'Match already ended.',
        'Battle Royale match already started.',
        'Server is full.',
      ].includes(err.message)
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `rooms/${roomData.id}/members/${user.uid}`);
  }
}

export async function updateFirebaseMemberLoadout(
  roomId: string,
  uid: string,
  patch: { rosterId?: AuraRosterId; weaponId?: string; ready?: boolean },
): Promise<void> {
  const path = `rooms/${roomId}/members/${uid}`;
  try {
    const memberRef = doc(db, 'rooms', roomId, 'members', uid);
    const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.rosterId) {
      const r = validateRoster(patch.rosterId);
      data.rosterId = r;
      data.character = AURA_ROSTER_BY_ID[r].netCharacter;
      if (patch.weaponId !== undefined) {
        data.weaponId = sanitizeWeaponId(patch.weaponId, r);
      }
    } else if (patch.weaponId !== undefined) {
      data.weaponId = sanitizeWeaponId(patch.weaponId, DEFAULT_ROSTER_ID);
    }
    if (typeof patch.ready === 'boolean') {
      data.ready = patch.ready;
    }
    await updateDoc(memberRef, data);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function startFirebaseMatch(roomId: string): Promise<void> {
  const path = `rooms/${roomId}`;
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      phase: 'playing',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function leaveFirebaseRoom(
  roomId: string,
  uid: string,
  fallbackNextMember?: FirebaseMemberDoc | null,
): Promise<void> {
  const roomRef = doc(db, 'rooms', roomId);
  const memberRef = doc(db, 'rooms', roomId, 'members', uid);
  const profileRef = doc(db, 'profiles', uid);
  const path = `rooms/${roomId}`;

  try {
    await runTransaction(db, async (tx) => {
      const rSnap = await tx.get(roomRef);
      const mSnap = await tx.get(memberRef);

      tx.update(profileRef, {
        roomCode: '',
        roomName: '',
        updatedAt: serverTimestamp(),
      });

      if (!rSnap.exists()) return;
      const r = rSnap.data() as FirebaseRoomDoc;

      if (mSnap.exists()) {
        tx.delete(memberRef);
      }

      const remainingCount = Math.max(0, r.playerCount - (mSnap.exists() ? 1 : 0));
      if (remainingCount === 0 && r.hostUid === uid) {
        if (r.hasPassword) {
          tx.delete(doc(db, 'rooms', roomId, 'secrets', 'lock'));
        }
        tx.delete(roomRef);
      } else if (r.hostUid === uid && fallbackNextMember && fallbackNextMember.uid !== uid) {
        const nextMemberRef = doc(db, 'rooms', roomId, 'members', fallbackNextMember.uid);
        tx.update(nextMemberRef, { isHost: true, updatedAt: serverTimestamp() });
        tx.update(roomRef, {
          hostUid: fallbackNextMember.uid,
          hostName: fallbackNextMember.name,
          playerCount: remainingCount,
          updatedAt: serverTimestamp(),
        });
      } else if (mSnap.exists()) {
        tx.update(roomRef, {
          playerCount: remainingCount,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function recordFirebaseMatchEnd(
  roomId: string,
  user: User,
  profile: FirebaseProfileDoc,
  opts: {
    roomName: string;
    mode: MapMode;
    isHost: boolean;
    winnerName: string;
    won: boolean;
    kills: number;
    participantUids: string[];
  },
): Promise<void> {
  const cleanWinner = (opts.winnerName || 'Survivor').replace(/[<>"'`\x00-\x1f]/g, '').trim().slice(0, 18) || 'Survivor';
  const participants = Array.from(new Set([user.uid, ...opts.participantUids])).slice(0, 100);
  const matchId = `m_${Date.now()}_${roomId.slice(0, 12)}`;

  try {
    const batch = writeBatch(db);
    if (opts.isHost) {
      batch.update(doc(db, 'rooms', roomId), {
        phase: 'ended',
        winnerName: cleanWinner,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'matches', matchId), {
        id: matchId,
        roomId,
        roomName: sanitizeRoomName(opts.roomName, 'Aura Server'),
        mode: opts.mode,
        hostUid: user.uid,
        winnerName: cleanWinner,
        totalPlayers: Math.max(1, Math.min(100, participants.length)),
        participantUids: participants,
        createdAt: serverTimestamp(),
      });
    }
    batch.update(doc(db, 'profiles', user.uid), {
      wins: profile.wins + (opts.won ? 1 : 0),
      kills: profile.kills + Math.max(0, Math.round(opts.kills)),
      matchesPlayed: profile.matchesPlayed + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `matches/${matchId}`);
  }
}
