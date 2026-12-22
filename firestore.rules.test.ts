/**
 * Firestore Security Rules TDD Specification (Dirty Dozen Adversarial Suite)
 * Designed to verify all 12 attack vectors return PERMISSION_DENIED under @firebase/rules-unit-testing.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Profile Write',
    collectionPath: 'profiles/attacker_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'attacker_uid', playerId: 'WZ-111111', username: 'Hacker' },
  },
  {
    id: 2,
    name: 'Unverified Email Room Create',
    collectionPath: 'rooms/room_unverified',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'room_unverified', code: 'ABC123', name: 'Unverified', hostUid: 'u2', serverType: 'public' },
  },
  {
    id: 3,
    name: 'Cross-User PII Read Attempt',
    collectionPath: 'users/victim_uid/private/account',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    payload: {},
  },
  {
    id: 4,
    name: 'Shadow Privilege Field Injection',
    collectionPath: 'profiles/u1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'u1', playerId: 'WZ-AB12CD', username: 'PlayerOne', isAdmin: true, role: 'superadmin' },
  },
  {
    id: 5,
    name: 'Host UID Spoofing on Room Create',
    collectionPath: 'rooms/room_spoof',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'room_spoof', code: 'XYZ789', name: 'Spoofed', hostUid: 'victim_uid', serverType: 'public' },
  },
  {
    id: 6,
    name: 'Path ID Poisoning',
    collectionPath: 'rooms/invalid$id!with.bad#chars',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'invalid$id!with.bad#chars' },
  },
  {
    id: 7,
    name: 'Locked Username Mutation Attempt',
    collectionPath: 'profiles/u1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { username: 'ChangedName', usernameLower: 'changedname', usernameLocked: false },
  },
  {
    id: 8,
    name: 'Secret Password Lock Read Attempt',
    collectionPath: 'rooms/room_priv/secrets/lock',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    payload: {},
  },
  {
    id: 9,
    name: 'Wrong Password Proof Join Bypass',
    collectionPath: 'rooms/room_priv/members/u2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'u2', roomId: 'room_priv', authProof: '00000000deadbeef', isHost: false },
  },
  {
    id: 10,
    name: 'Non-Host Match Start Hijack',
    collectionPath: 'rooms/room_pub',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { phase: 'playing' },
  },
  {
    id: 11,
    name: 'Terminal Match State Reopen',
    collectionPath: 'rooms/room_ended',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { phase: 'lobby', winnerName: '' },
  },
  {
    id: 12,
    name: 'Match Timestamp Forgery & Non-Participant Scrape',
    collectionPath: 'matches/m_forged',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'm_forged', createdAt: '2020-01-01T00:00:00Z', participantUids: ['u1'] },
  },
];
