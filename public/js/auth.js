// Firebase 초기화 + 구글 로그인 + 관리자 판별
//  · 로그인은 구글 계정만 사용 (익명 로그인 없음)
//  · 관리자 이메일은 브라우저 코드에 두지 않는다. firestore.rules 의 isAdmin() 이 이메일을 검증하고,
//    클라이언트는 "관리자만 읽을 수 있는 문서(admin/probe) 읽기"가 통과하는지로 관리자 여부를 판별한다.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  getFirestore, doc, getDoc, setDoc, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

// 첫 인증 상태가 정해질 때까지 기다린다
export const ready = new Promise((resolve) => {
  const off = onAuthStateChanged(auth, (u) => { off(); resolve(u); });
});

export async function googleLogin() {
  try {
    const { user } = await signInWithPopup(auth, provider);
    await touchUser(user);
    return user;
  } catch (e) {
    if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return null;
    throw e;
  }
}

export async function logout() {
  await signOut(auth);
  location.replace('/');
}

// 로그인 기록: users/{uid} (본인만 쓰기, 관리자는 전체 읽기)
async function touchUser(u) {
  try {
    await setDoc(doc(db, 'users', u.uid), {
      uid: u.uid, email: u.email || '', name: u.displayName || '', photoURL: u.photoURL || '',
      lastLoginAt: serverTimestamp(),
    }, { merge: true });
  } catch (e) { console.warn('[auth] users 기록 실패', e.code || e); }
}

// 관리자 판별: admin/probe 읽기는 firestore.rules 에서 관리자만 허용
export async function checkAdmin() {
  if (!auth.currentUser) return false;
  try { await getDoc(doc(db, 'admin', 'probe')); return true; } catch { return false; }
}

// 공통 헤더의 사용자 표시
export function renderWho(el, u) {
  if (!el || !u) return;
  el.innerHTML = '';
  if (u.photoURL) { const img = document.createElement('img'); img.src = u.photoURL; img.alt = ''; img.referrerPolicy = 'no-referrer'; el.append(img); }
  const span = document.createElement('span'); span.textContent = u.email || u.displayName || ''; el.append(span);
  const btn = document.createElement('button'); btn.className = 'small'; btn.textContent = '로그아웃'; btn.onclick = logout; el.append(btn);
}
