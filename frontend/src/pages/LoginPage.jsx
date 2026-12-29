import { Component, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { authApi } from '../api.js';
import { explain } from '../services/stations/errors.js';
import { signedOutThisTab, useAuth } from '../auth/AuthContext.jsx';
import AuthIcon from '../components/AuthIcons.jsx';
import ForestGlass from '../components/ForestGlass.jsx';
import { introCardOffset } from '../components/introLayout.js';
import { dropRangerFile, rangerFile } from '../components/rangerFile.js';
const LoginCanopyScene = lazy(() => import('../components/LoginCanopyScene.jsx'));

/** The 3D scene is decoration: if its code cannot be loaded, or it fails, the page carries on without it (without this guard the whole login page disappeared). */
class SceneGuard extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

const FOREST = '/images/login-forest-clear';
/** How long the card and the ranger take to fade once access is verified (entry.css: .is-entered). */
const CARD_EXIT_MS = 380;

const BUTTON = { idle: 'Enter the field workspace', busy: 'Authenticating credentials', done: 'Access verified' };

/** entered: the user is signed in and the workspace is being opened behind this page. onIntent: someone starts to use the form. */
export default function LoginPage({ entered = false, onIntent }) {
  const { signIn, connectionError, ended, slow, refreshSession } = useAuth();
  const [identifier, setIdentifier] = useState(''), [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false), [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [forgotOpen, setForgotOpen] = useState(false), [forgotNote, setForgotNote] = useState(''), [forgotBusy, setForgotBusy] = useState(false), [registerHelp, setRegisterHelp] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false), [introComplete, setIntroComplete] = useState(false), [cardAppeared, setCardAppeared] = useState(true); // the card is never hidden by the intro
  const [forestReady, setForestReady] = useState(false), [resting, setResting] = useState(false), [retrying, setRetrying] = useState(false);
  const cardRef = useRef(null);
  const cardContentRef = useRef(null);
  const goHome = useRef(null);   // brings the card to its place at once
  const forestRef = useRef(null);
  const submitting = useRef(false);
  const location = useLocation();
  // Straight after signing out (in this tab) the form must be usable at once: no intro, the card starts at home and
  // the ranger is already seated on it.
  const [skipIntro] = useState(() => Boolean(location.state?.signedOut) || signedOutThisTab());
  useLayoutEffect(() => { if (skipIntro) setIntroComplete(true); }, [skipIntro]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, []);

  // The intro begins with the card off centre (the ranger's rope tows it into place). Place it there before the first
  // paint so it never jumps when the scene loads; if the scene does not take over, or the form is used first, it
  // glides straight home.
  useLayoutEffect(() => {
    const card = cardRef.current, screen = card?.closest('main');
    if (!card || !screen || skipIntro || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const area = screen.getBoundingClientRect(), parent = card.offsetParent?.getBoundingClientRect();
    if (!parent) return undefined;
    const left = parent.left - area.left + card.offsetLeft, top = parent.top - area.top + card.offsetTop;
    const field = card.querySelector('.auth-field');
    const { dx, dy } = introCardOffset({ W: area.width, H: area.height, card: { left, top, right: left + card.offsetWidth, bottom: top + card.offsetHeight }, inputTop: field ? field.getBoundingClientRect().top - area.top : undefined });
    if (!dx && !dy) return undefined;
    card.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    card.classList.add('auth-card-towed');
    const home = () => {
      if (card.dataset.introCard) return;
      card.dataset.introCard = 'home';
      card.style.transition = 'transform .4s cubic-bezier(.2,.7,.2,1)';
      card.style.transform = '';
      card.classList.remove('auth-card-towed');
    };
    goHome.current = home;
    screen.addEventListener('pointerdown', home);   // (anywhere: the card itself may still be out of sight)
    card.addEventListener('focusin', home);
    const timer = window.setTimeout(home, 2500);
    return () => { window.clearTimeout(timer); screen.removeEventListener('pointerdown', home); card.removeEventListener('focusin', home); };
  }, []);

  // The ranger's file is the largest one: its download begins at once, side by side with the code of the 3D scene.
  useEffect(() => { if (window.WebGLRenderingContext) rangerFile().catch(() => {}); }, []);

  const revealCard = useCallback(() => setCardAppeared(true), []);
  const finishArrival = useCallback(() => { setCardAppeared(true); setIntroComplete(true); }, []);
  const carryOn = useCallback(() => { dropRangerFile(); if (cardRef.current) delete cardRef.current.dataset.introCard; goHome.current?.(); finishArrival(); }, [finishArrival]);

  // A cached picture can be complete before React attaches onLoad.
  useEffect(() => { if (forestRef.current?.complete) setForestReady(true); }, []);
  // Once the card has faded the 3D scene stops drawing: the dashboard gets the processor and graphics card to itself.
  useEffect(() => {
    if (!entered) return undefined;
    const timer = setTimeout(() => setResting(true), CARD_EXIT_MS);
    return () => clearTimeout(timer);
  }, [entered]);

  const submit = async (event) => {
    event.preventDefault();
    if (submitting.current || entered || !identifier.trim() || !password) return;   // one sign-in at a time
    submitting.current = true;
    setError(''); setBusy(true); setForgotOpen(false);
    try {
      await signIn(identifier.trim(), password, rememberMe);
    } catch (loginError) {
      setError(loginError.status === 401 ? 'Those sign-in details were not recognized. Check them and try again.' : explain(loginError));
    } finally { submitting.current = false; setBusy(false); }
  };
  // FR-USR-006: the request goes to the person's administrator, who sets a new password on the Users page.
  const askForPassword = async () => {
    setForgotBusy(true);
    try { const answer = await authApi.passwordReset(identifier.trim()); setForgotNote(answer?.message || 'Your administrator has been asked to set a new password for you.'); }
    catch (failure) { setForgotNote(failure.status === 0 ? 'The request could not be sent. Check your connection and try again.' : 'The request could not be sent. Try again in a moment.'); }
    finally { setForgotBusy(false); }
  };
  const retry = async () => { setRetrying(true); await refreshSession(); setRetrying(false); };
  const buttonState = entered ? 'done' : busy ? 'busy' : 'idle';

  return <main className={`auth-login-screen ${introComplete ? 'auth-arrived' : 'auth-warming'} ${reducedMotion ? 'auth-reduced-motion' : ''} ${forestReady ? 'is-forest-ready' : ''}`} inert={entered ? '' : undefined}>
    <img ref={forestRef} className="auth-forest-plate" src={`${FOREST}-1672.webp`} srcSet={[1672, 2560, 3344].map((w) => `${FOREST}-${w}.webp ${w}w`).join(', ')} sizes="(max-width: 680px) 800px, max(100vw, 178vh)" onLoad={() => setForestReady(true)} alt="" aria-hidden="true" />
    <SceneGuard onFail={carryOn}><Suspense fallback={null}><LoginCanopyScene cardRef={cardRef} reducedMotion={reducedMotion} skipIntro={skipIntro} resting={resting} onCardReveal={revealCard} onComplete={finishArrival} /></Suspense></SceneGuard>
    <div className="auth-forest-shade"/>
    <header className="auth-brand"><span className="auth-brand-mark">Z</span><span><b>ZOVIVE</b><small>WILDLIFE INTELLIGENCE</small></span></header>
    <div className="auth-scene-layout">
      <section ref={cardRef} className={`auth-card auth-login-card ${cardAppeared ? 'auth-card-visible' : 'auth-card-pending'}`} aria-labelledby="login-title" aria-hidden={!cardAppeared} onFocus={onIntent}>
        <ForestGlass cardRef={cardRef} forestRef={forestRef} ready={forestReady}/>
        <div ref={cardContentRef} className="auth-card-content">
        <div className="auth-card-top"><span className="auth-eyebrow"><i/> FIELD ACCESS</span></div>
        <div className="auth-emblem"><AuthIcon name="leaf" size={22}/></div>
        <h1 id="login-title">Welcome back.</h1>
        <p className="auth-lead">Sign in to your wildlife intelligence workspace.</p>
        <form onSubmit={submit} noValidate>
          <label className="auth-field"><span>Email or username</span><div className="auth-input-wrap"><AuthIcon name="user"/><input type="text" value={identifier} readOnly={busy} onChange={(event) => setIdentifier(event.target.value)} placeholder="Enter your email or username" autoComplete="username" required maxLength={254}/></div></label>
          <label className="auth-field"><span>Password</span><div className="auth-input-wrap"><AuthIcon name="lock"/><input type={showPassword ? 'text' : 'password'} value={password} readOnly={busy} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" autoComplete="current-password" required maxLength={72}/><button className="auth-show-password" type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? 'Hide' : 'Show'}</button></div></label>
          <div className="auth-form-options"><label className="auth-remember"><input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)}/><span>Remember this device</span></label><button className="auth-forgot" type="button" onClick={() => { setForgotOpen((value) => !value); setForgotNote(''); setError(''); }}>Forgot password?</button></div>
          {forgotOpen && <div className="auth-info auth-forgot-box" role="status">{forgotNote || <>Type your username or email above, then send the request. Your administrator will be asked to set a new password for you.</>}
            {!forgotNote && <button type="button" disabled={forgotBusy || !identifier.trim()} onClick={askForPassword}>{forgotBusy ? 'Sending…' : 'Send request'}</button>}</div>}
          {error && <div className="auth-error" role="alert">{error}</div>}
          <button className={`auth-submit is-${buttonState}`} type="submit" disabled={buttonState === 'idle' && (!identifier.trim() || !password)} aria-disabled={buttonState !== 'idle'} aria-busy={busy}>
            <span className="auth-submit-label" key={buttonState}>{BUTTON[buttonState]}</span>
            <span className="auth-submit-icon" aria-hidden="true"><AuthIcon name="arrow"/><i className="auth-ring"/><AuthIcon name="check"/></span>
          </button>
        </form>
        <div className="auth-card-foot"><AuthIcon name="leaf" size={13}/><span>For authorised ZOVIVE field staff</span></div>
        <div className="auth-registration-help"><button type="button" onClick={()=>setRegisterHelp((open)=>!open)} aria-expanded={registerHelp}>{registerHelp?'Hide account help':'Need an account?'}</button>{registerHelp&&<p>Accounts are created by your ZOVIVE administrator. Ask them to register you, then sign in here with the username and password they give you.{import.meta.env.DEV&&<> Development only: run <code>backend\start-local.ps1</code> to choose the first administrator account.</>}</p>}</div>
        </div>
      </section>
    </div>
    {!entered && location.state?.reason === 'idle' && !connectionError && <div className="auth-notice" role="status">You were signed out after a period without activity. Sign in again to continue.</div>}
    {!entered && ended && location.state?.reason !== 'idle' && !connectionError && <div className="auth-notice" role="status">Your session has ended. Sign in again to continue where you were.</div>}
    {!entered && (connectionError || slow) && <div className={`auth-notice ${connectionError ? 'is-error' : ''}`} role="status">{connectionError
      ? <><span><b>{connectionError.title}.</b> {connectionError.hint}</span><button type="button" onClick={retry} disabled={retrying}>{retrying ? 'Connecting…' : 'Try again'}</button></>
      : <><i className="auth-ring"/><span><b>The server is starting.</b> After a quiet period this can take up to a minute. {busy ? 'You will be signed in as soon as it answers.' : 'You can fill in your details meanwhile.'}</span></>}</div>}
    <div className="auth-video-label"><i/> {introComplete ? 'CINEMATIC RAINFOREST' : 'FIELD OFFICER ARRIVING'} <span>·</span> NORTH CANOPY</div>
    <footer className="auth-footer"><span>OBSERVING THE WILD · PROTECTING WHAT MATTERS</span><span className="auth-footer-credit">ZOVIVE · NORTH CANOPY</span></footer>
  </main>;
}
