import { useState } from "react";
import { readApiResponse } from "../data/apiResponse";
import NoiseRevealLogo from "../components/layout/NoiseRevealLogo";
import "./AccountPage.css";
import "../styles/loginCalm.css";

const initialFields = { firstName: "", lastName: "", email: "", phone: "", organization: "", department: "", password: "", confirm: "" };
const titles = {login:'Logga in',register:'Ansök om konto',verify:'Bekräfta e-postadress',resend:'Skicka ny länk'};
const descriptions = {
  login:'Ange dina uppgifter för att komma till ditt konto.',
  register:'Fyll i dina uppgifter. Du får ett mejl för att bekräfta adressen och välja lösenord. Sedan granskar en administratör din ansökan.',
  verify:'Välj ett lösenord för att bekräfta adressen och slutföra din kontoansökan.',
  resend:'Ange adressen du använde för att ansöka om konto.',
};
function Field({ name, label, error, children }) {
  return <div className={`jsf-login-control${error ? " has-error" : ""}`}>
    <label htmlFor={`login-${name}`}>{label}</label>{children}
    {error && <p className="jsf-login-field-error" id={`login-${name}-error`}>{error}</p>}
  </div>;
}
export default function AdminLoginPage({ goBackToLanding, onAccountLogin, initialMessage = '' }) {
  const [verificationToken] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('bekrafta-epost'));
  const [view, setView] = useState(verificationToken === null ? 'login' : 'verify');
  const [fields, setFields] = useState(initialFields);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(initialMessage);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const email = fields.email;
  const update = (key, value) => {
    setFields(previous => ({ ...previous, [key]: value }));
    setErrors(previous => { const next = { ...previous }; delete next[key]; if (key === "password") delete next.confirm; return next; });
  };
  const inputProps = name => ({ id: `login-${name}`, "aria-invalid": errors[name] ? true : undefined, "aria-describedby": errors[name] ? `login-${name}-error` : undefined });
  const textField = (name, label, extra = {}) => <Field name={name} label={label} error={errors[name]}><input {...extra} {...inputProps(name)} value={fields[name]} onChange={event => update(name, event.target.value)}/></Field>;
  function clearVerificationLink() {
    if (view === 'verify') window.history.replaceState(window.history.state,'',window.location.pathname + window.location.search);
  }
  function changeView(next) {
    clearVerificationLink();
    setView(next);
    setFields(previous => ({...previous,password:'',confirm:''}));
    setMessage('');
    setErrors({});
    setShowPassword(false);
  }
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setMessage(""); setSuccess(false);
    const next = {};
    if (view === "register") {
      if (!fields.firstName.trim()) next.firstName = "Fyll i ditt förnamn.";
      if (!fields.lastName.trim()) next.lastName = "Fyll i ditt efternamn.";
    }
    if (view !== 'verify') {
      if (!email.trim()) next.email = "Fyll i din e-postadress.";
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = "Ange en giltig e-postadress, till exempel namn@foretag.se.";
    }
    if (view === "register" && !fields.organization.trim()) next.organization = "Fyll i din organisation eller verksamhet.";
    if ((view === 'login' || view === 'verify') && !fields.password) next.password = "Fyll i ditt lösenord.";
    if (view === 'verify') {
      if (fields.password.length < 12 || fields.password.length > 128) next.password = 'Lösenordet måste vara 12–128 tecken.';
      if (!fields.confirm) next.confirm = "Skriv lösenordet igen för att bekräfta.";
      else if (fields.password !== fields.confirm) next.confirm = "Lösenorden matchar inte.";
    }
    setErrors(next);
    if (Object.keys(next).length) { document.getElementById(`login-${Object.keys(next)[0]}`)?.focus(); return; }
    setBusy(true);
    try {
      const {password,firstName,lastName,phone,organization,department} = fields;
      const requests = {
        login:['login',{email:email.trim(),password}],
        register:['register',{firstName,lastName,phone,organization,department,email:email.trim()}],
        verify:['verify-email',{token:verificationToken,password}],
        resend:['resend-verification',{email:email.trim()}],
      };
      const [route,body] = requests[view];
      const response = await fetch(`/api/account/${route}`, {
        method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body),
      });
      const data = await readApiResponse(response);
      if (view !== 'login') { changeView("login"); setMessage(data.message); }
      else {
        setSuccess(true);
        await onAccountLogin?.(data.user, data.token);
      }
    } catch (error) { setSuccess(false); setMessage(error.message || "Ett fel inträffade."); }
    finally { setBusy(false); }
  }
  return <main className={`jsf-login-screen jsf-calm-login${success ? " jsf-login-success" : ""}`}>
    <button type="button" className="jsf-login-back jsf-back-link" onClick={() => {clearVerificationLink(); goBackToLanding?.();}}>← Till beställningssidan</button>
    <div className="jsf-login-shell">
      <div className="jsf-login-brands">
        <NoiseRevealLogo className="jsf-login-logo" src="/jsf-logo.jpg" alt="Jönköpings Skyltfabrik"/>
        <NoiseRevealLogo className="jsf-login-region-logo" src="/logoRJL_transparent.png" alt="Region Jönköpings län" delay={400} duration={3200}/>
      </div>
      <div className="jsf-login-content">
        <h1>{titles[view]}</h1>
        <p className="jsf-login-subtitle">{descriptions[view]}</p>
        <form onSubmit={submit} noValidate className="jsf-login-form">
          {view === "register" && <div className="jsf-login-grid">{textField("firstName", "Förnamn", { required: true, autoComplete: "given-name" })}{textField("lastName", "Efternamn", { required: true, autoComplete: "family-name" })}</div>}
          {view !== 'verify' && <Field name="email" label="E-postadress" error={errors.email}><div className="jsf-login-field"><input {...inputProps("email")} type="email" required autoComplete="email" placeholder="namn@foretag.se" value={email} onChange={event => update("email", event.target.value)}/><span aria-hidden="true">✉</span></div></Field>}
          {view === "register" && <><div className="jsf-login-grid">{textField("phone", "Telefon", { type: "tel", autoComplete: "tel" })}{textField("organization", "Organisation / verksamhet", { required: true })}</div>{textField("department", "Avdelning / enhet")}</>}
          {(view === 'login' || view === 'verify') && <Field name="password" label="Lösenord" error={errors.password}><div className="jsf-login-field"><input {...inputProps("password")} type={showPassword ? "text" : "password"} required minLength={view === 'verify' ? 12 : undefined} maxLength={128} autoComplete={view === 'verify' ? 'new-password' : 'current-password'} placeholder="Ange ditt lösenord" value={fields.password} onChange={event => update("password", event.target.value)}/><button className="jsf-login-eye" type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? "Dölj lösenord" : "Visa lösenord"}>{showPassword ? "Dölj" : "Visa"}</button></div></Field>}
          {view === 'verify' && <>{textField('confirm','Bekräfta lösenord',{type:showPassword ? 'text' : 'password',required:true,minLength:12,maxLength:128,autoComplete:'new-password'})}<p className="jsf-login-help">Välj ett lösenord med minst 12 tecken.</p></>}
          {(view === 'login' || view === 'verify') && <div className="jsf-login-options">
            <button type="button" onClick={() => changeView('resend')}>Skicka ny verifieringslänk</button>
            {view === 'login' && <button type="button" onClick={() => setMessage("Lösenordsåterställning via e-post är ännu inte aktiverad. Kontakta administratören för hjälp.")}>Glömt lösenord?</button>}
          </div>}
          {Object.keys(errors).length > 0 && <p className="jsf-login-validation-summary" role="alert">Kontrollera de markerade fälten.</p>}
          {message && <p className="jsf-login-notice" role="status">{message}</p>}
          <button className="jsf-login-submit" disabled={busy} type="submit">{success ? "Öppnar ditt konto …" : busy ? "Vänta..." : view === 'register' ? 'Skicka ansökan' : titles[view]} <span aria-hidden="true">→</span></button>
        </form>
        <div className="jsf-login-divider"><span>eller</span></div>
        <button type="button" className={`jsf-login-alternate${view === 'login' ? '' : ' jsf-back-link'}`} onClick={() => changeView(view === 'login' ? 'register' : 'login')}>{view === 'login' ? 'Ansök om konto' : '← Tillbaka till inloggning'}</button>
        <p className="jsf-login-caption">{view === "register" ? "Du kan beställa utan konto medan din ansökan granskas." : "Alla kontoansökningar granskas innan kontot aktiveras."}</p>
      </div>
    </div>
  </main>;
}
