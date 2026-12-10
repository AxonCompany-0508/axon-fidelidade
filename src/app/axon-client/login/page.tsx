
"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { criarCliente } from "@/lib/supabase/client";
import AxonClientBrand from "../_components/Brand";

type View =
  | "login"
  | "signup"
  | "recovery"
  | "activate-client"
  | "new-password"
  | "setup"
  | "confirmation";

export default function AxonClientLoginPage() {
  const router = useRouter();
  const supabase = useMemo(() => criarCliente(), []);

  const [view, setView] = useState<View>("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agencyName, setAgencyName] = useState("Axon Agência");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [firstAccess, setFirstAccess] = useState(false);
  const [inviteToken, setInviteToken] = useState("");
  const [inviteCompany, setInviteCompany] = useState("");

  useEffect(() => {
    let active = true;

    const params = new URLSearchParams(window.location.search);
    const portalInviteToken = params.get("invite");

    if (portalInviteToken) {
      setInviteToken(portalInviteToken);
      setView("activate-client");
      supabase.functions
        .invoke("axon-client-invites", {
          body: { action: "preview", token: portalInviteToken }
        })
        .then(({ data, error: invitePreviewError }) => {
          if (!active) return;
          if (invitePreviewError || !data?.ok) {
            setView("login");
            setError("Este convite expirou, já foi utilizado ou não é válido. Peça à agência para gerar um novo link.");
            return;
          }
          setEmail(String(data.email || "").trim().toLowerCase());
          setInviteCompany(String(data.company_name || "sua empresa"));
          setView("activate-client");
        })
        .catch(() => {
          if (!active) return;
          setView("login");
          setError("Não foi possível validar o convite. Peça à agência para gerar um novo link.");
        });

      return () => {
        active = false;
      };
    }

    const legacyFirstAccessLink = params.get("first_access") === "1";
    if (legacyFirstAccessLink) {
      setView("login");
      setError("Este link de ativação é antigo. Peça à agência para gerar um novo convite individual.");
      params.delete("first_access");
      params.delete("email");
      window.history.replaceState({}, "", window.location.pathname + (params.toString() ? `?${params.toString()}` : ""));
      return () => {
        active = false;
      };
    }

    const hasPkceCallback = params.has("code");
    const firstAccessLink = params.get("first_access") === "1";
    const recoveryLink =
      window.location.hash.includes("type=recovery") ||
      params.get("type") === "recovery";
    const inviteError = params.get("invite_error");
    const invitedEmail = params.get("email");
    if (invitedEmail) setEmail(invitedEmail.trim().toLowerCase());

    if (inviteError === "invalid") {
      setError(
        "Este convite expirou, já foi utilizado ou não pôde ser confirmado. Peça à agência para enviar um novo convite."
      );
      params.delete("invite_error");
      const remainingQuery = params.toString();
      window.history.replaceState(
        {},
        "",
        window.location.pathname +
          (remainingQuery ? `?${remainingQuery}` : "") +
          window.location.hash
      );
    }

    // Supabase's browser client exchanges the confirmation code automatically.
    supabase.auth.getSession().then(async ({ data, error: sessionError }) => {
      if (!active) return;

      if (sessionError) {
        setError(sessionError.message);
        if (firstAccessLink) setView("activate-client");
        return;
      }

      if (firstAccessLink) {
        setFirstAccess(false);

        if (data.session && hasPkceCallback) {
          window.sessionStorage.removeItem("axon-client:first-access");
          const url = new URL(window.location.href);
          url.searchParams.delete("first_access");
          window.history.replaceState({}, "", url.pathname + (url.search ? url.search : ""));

          try {
            await identifyAccess();
          } catch (cause) {
            if (active) {
              setView("login");
              setError(
                cause instanceof Error
                  ? cause.message
                  : "Não foi possível abrir o portal da empresa."
              );
            }
          }
        } else {
          // One form for email + password; confirmation uses Supabase's
          // existing default Confirm Signup email template.
          window.sessionStorage.removeItem("axon-client:first-access");
          setView("activate-client");
        }
        return;
      }

      if (recoveryLink) {
        if (data.session) {
          setView("new-password");
        } else {
          setView("login");
          setError("O link de recuperação expirou ou já foi utilizado. Solicite outro.");
        }
        return;
      }

      if (!data.session) return;

      identifyAccess().catch((cause) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Não foi possível identificar seu acesso."
          );
        }
      });
    });;

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase]);

  function clearFeedback() {
    setError("");
    setNotice("");
  }

  async function identifyAccess() {
    const { data: auth, error: authError } = await supabase.auth.getUser();

    if (authError) throw authError;

    if (!auth.user) {
      setView("login");
      return;
    }

    const { data: memberships, error: membershipError } = await supabase
      .from("axon_client_agency_members")
      .select("agency_id,role")
      .eq("user_id", auth.user.id)
      .limit(1);

    if (membershipError) throw membershipError;

    if (memberships?.length) {
      router.replace("/axon-client");
      return;
    }

    const { data: clientMemberships, error: clientMembershipError } = await supabase
      .from("axon_client_client_memberships")
      .select("client_id")
      .eq("user_id", auth.user.id)
      .limit(1);

    if (clientMembershipError) throw clientMembershipError;

    if (clientMemberships?.length) {
      router.replace("/axon-client/portal");
      return;
    }

    const { data: claimedClient, error: claimError } =
      await supabase.rpc("axon_client_claim_my_invitation");

    if (claimError) {
      throw new Error(
        claimError.message.includes("axon_client_claim_my_invitation")
          ? "A etapa de convites ainda não foi ativada no Supabase. A agência precisa aplicar a migração do Axon Client."
          : claimError.message
      );
    }

    if (claimedClient) {
      router.replace("/axon-client/portal");
      return;
    }

    const { data: linkedClient, error: clientError } = await supabase
      .from("axon_client_clients")
      .select("id")
      .eq("user_id", auth.user.id)
      .limit(1)
      .maybeSingle();

    if (clientError) throw clientError;

    if (linkedClient) {
      router.replace("/axon-client/portal");
      return;
    }

    setView("setup");
  }

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();
    setBusy(true);

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password
      });

      if (signInError) throw signInError;

      await identifyAccess();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível entrar. Confira seu e-mail e sua senha."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSignup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();
    setBusy(true);

    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          data: { full_name: fullName.trim() },
          emailRedirectTo: `${window.location.origin}/axon-client/login`
        }
      });

      if (signUpError) throw signUpError;

      if (data.session) {
        await identifyAccess();
      } else {
        setView("confirmation");
        setNotice(
          "Enviamos uma confirmação para seu e-mail. Confirme o endereço e depois entre para configurar o workspace da agência."
        );
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível criar sua conta."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleActivateClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();

    if (!inviteToken) {
      setError("Este convite não é válido. Peça à agência para gerar um novo link.");
      return;
    }
    if (password.length < 8) {
      setError("Crie uma senha com pelo menos 8 caracteres.");
      return;
    }

    setBusy(true);

    try {
      const { data, error: activationError } = await supabase.functions.invoke(
        "axon-client-invites",
        {
          body: {
            action: "activate",
            token: inviteToken,
            password
          }
        }
      );

      if (activationError) throw activationError;

      if (data?.code === "account_exists") {
        const { error: loginError } = await supabase.auth.signInWithPassword({
          email: String(data.email || email).trim().toLowerCase(),
          password
        });

        if (loginError) {
          throw new Error("Este e-mail já possui uma conta. Digite a senha que já utiliza ou recupere sua senha antes de aceitar o convite.");
        }

        const { data: accepted, error: acceptError } = await supabase.functions.invoke(
          "axon-client-invites",
          {
            body: {
              action: "accept",
              token: inviteToken
            }
          }
        );

        if (acceptError) throw acceptError;
        if (!accepted?.ok) {
          throw new Error("Não foi possível associar sua conta a este convite. Solicite um novo link à agência.");
        }
      } else if (data?.ok) {
        const { error: loginError } = await supabase.auth.signInWithPassword({
          email: String(data.email || email).trim().toLowerCase(),
          password
        });

        if (loginError) {
          throw new Error("Seu acesso foi criado. Entre na tela de login com a senha que acabou de cadastrar.");
        }
      } else {
        const messages: Record<string, string> = {
          invalid_invite: "Este convite expirou, já foi utilizado ou não é válido. Peça à agência para gerar outro.",
          weak_password: "Crie uma senha com pelo menos 8 caracteres.",
          already_linked: "Este cliente já possui um acesso vinculado ao portal."
        };
        throw new Error(messages[data?.code] || data?.message || "Não foi possível ativar seu portal.");
      }

      const currentUrl = new URL(window.location.href);
      currentUrl.searchParams.delete("invite");
      window.history.replaceState(
        {},
        "",
        currentUrl.pathname +
          (currentUrl.search ? currentUrl.search : "") +
          currentUrl.hash
      );

      setInviteToken("");
      setNotice("Acesso ativado. Abrindo seu portal…");
      await identifyAccess();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível ativar seu portal."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRecovery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();
    setBusy(true);

    try {
      const { error: recoveryError } =
        await supabase.auth.resetPasswordForEmail(
          email.trim().toLowerCase(),
          {
            redirectTo: `${window.location.origin}/axon-client/login`
          }
        );

      if (recoveryError) throw recoveryError;

      setNotice(
        "Se o e-mail estiver cadastrado, você receberá um link para redefinir sua senha."
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível solicitar a recuperação."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();

    if (password.length < 8) {
      setError("Sua senha precisa ter pelo menos 8 caracteres.");
      return;
    }

    setBusy(true);

    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData.session) {
        throw new Error("Sua sessão de convite não está ativa. Peça um novo convite e abra o link recebido no mesmo navegador.");
      }

      const { error: updateError } = await supabase.auth.updateUser({
        password
      });

      if (updateError) throw updateError;

      // Só remove o marcador de primeiro acesso depois que a senha foi salva.
      if (firstAccess) {
        window.sessionStorage.removeItem("axon-client:first-access");
        const url = new URL(window.location.href);
        url.searchParams.delete("first_access");
        window.history.replaceState(
          {},
          "",
          url.pathname +
            (url.search ? url.search : "") +
            url.hash
        );
        setFirstAccess(false);
      }

      setNotice("Senha salva! Preparando seu acesso…");

      // Após salvar a senha, identifica o convite e libera o portal.
      await identifyAccess();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível atualizar sua senha."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateAgency(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();

    const cleanName = agencyName.trim();

    if (cleanName.length < 2) {
      setError("Informe um nome de agência com pelo menos 2 caracteres.");
      return;
    }

    setBusy(true);

    try {
      const { error: createError } = await supabase.rpc(
        "axon_client_create_agency",
        {
          p_name: cleanName
        }
      );

      if (createError) throw createError;

      router.replace("/axon-client");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível criar a agência."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    setBusy(true);

    await supabase.auth.signOut();

    setPassword("");
    window.sessionStorage.removeItem("axon-client:first-access");
    setFirstAccess(false);
    clearFeedback();
    setView("login");
    setBusy(false);
  }

  return (
    <main className="axon-auth-page">
      <div className="axon-auth-glow auth-glow-one" />
      <div className="axon-auth-glow auth-glow-two" />

      <header className="axon-auth-header">
        <AxonClientBrand subtitle="CLIENT OPERATING SYSTEM" />
        <span className="auth-header-note">
          <i /> AMBIENTE PRIVADO
        </span>
      </header>

      <section className="axon-auth-card">
        <div className="auth-card-top">
          <span className="auth-eyebrow">
            GESTÃO E EXPERIÊNCIA DO CLIENTE
          </span>
          <span className="auth-lock">⌑</span>
        </div>

        {view === "login" && (
          <>
            <h1>Bem-vindo de volta.</h1>

            <p className="auth-description">
              Entre para acessar o workspace da agência ou o portal exclusivo
              da sua empresa.
            </p>

            <form onSubmit={handleLogin} className="auth-form">
              <label>
                E-mail
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="voce@empresa.com.br"
                />
              </label>

              <label>
                Senha
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Sua senha"
                />
              </label>

              <button
                className="auth-forgot"
                type="button"
                onClick={() => {
                  clearFeedback();
                  setView("recovery");
                }}
              >
                Esqueci minha senha
              </button>

              <button className="auth-submit" disabled={busy}>
                {busy ? "Entrando…" : "Entrar no Axon Client"}
                <span>↗</span>
              </button>
            </form>

            <div className="auth-switch">
              É a primeira vez por aqui?{" "}
              <button
                onClick={() => {
                  clearFeedback();
                  setView("signup");
                }}
              >
                Criar workspace da agência
              </button>
            </div>

            <div className="auth-invite-note">
              É cliente de uma agência? Use o link de acesso enviado ao seu
              e-mail. O portal é ativado somente para empresas previamente
              cadastradas pela equipe.
            </div>
          </>
        )}

        {view === "signup" && (
          <>
            <h1>Crie o workspace.</h1>

            <p className="auth-description">
              Cadastre o responsável pela agência. Depois, você poderá
              adicionar empresas e enviar convites individuais para cada
              portal.
            </p>

            <form onSubmit={handleSignup} className="auth-form">
              <label>
                Nome completo
                <input
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  placeholder="Seu nome"
                />
              </label>

              <label>
                E-mail
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="voce@agencia.com.br"
                />
              </label>

              <label>
                Senha
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Mínimo de 8 caracteres"
                />
              </label>

              <button className="auth-submit" disabled={busy}>
                {busy ? "Criando acesso…" : "Criar acesso da agência"}
                <span>↗</span>
              </button>
            </form>

            <div className="auth-switch">
              <button
                onClick={() => {
                  clearFeedback();
                  setView("login");
                }}
              >
                ← Voltar para o login
              </button>
            </div>
          </>
        )}

        {view === "activate-client" && (
          <>
            <h1>Ative seu portal.</h1>

            <p className="auth-description">
              Seu convite individual para {inviteCompany || "sua empresa"} foi validado. Crie sua senha para liberar o acesso ao portal.
            </p>

            <div className="auth-invite-note">
              Acesso vinculado a <strong>{email}</strong>. O convite vale por 48 horas e só pode ser utilizado uma vez.
            </div>

            <form onSubmit={handleActivateClient} className="auth-form">
              <label>
                Crie sua senha ou informe a senha que já utiliza
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Mínimo de 8 caracteres"
                />
              </label>

              <button className="auth-submit" disabled={busy}>
                {busy ? "Ativando seu acesso…" : "Criar senha e acessar portal"}
                <span>↗</span>
              </button>
            </form>

            <div className="auth-invite-note">
              Não é necessário confirmar o e-mail. O link individual é a validação do convite.
            </div>
          </>
        )}

        {view === "recovery" && (
          <>
            <h1>Recuperar senha.</h1>

            <p className="auth-description">
              Informe seu e-mail. Enviaremos um link para criar uma nova senha.
            </p>

            <form onSubmit={handleRecovery} className="auth-form">
              <label>
                E-mail
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="voce@empresa.com.br"
                />
              </label>

              <button className="auth-submit" disabled={busy}>
                {busy ? "Enviando…" : "Enviar link de recuperação"}
                <span>↗</span>
              </button>
            </form>

            <div className="auth-switch">
              <button
                onClick={() => {
                  clearFeedback();
                  setView("login");
                }}
              >
                ← Voltar para o login
              </button>
            </div>
          </>
        )}

        {view === "new-password" && (
          <>
            <h1>
              {firstAccess
                ? "Defina sua senha de acesso."
                : "Crie uma nova senha."}
            </h1>

            <p className="auth-description">
              {firstAccess
                ? "Seu convite foi confirmado. Crie uma senha para acessar seu portal sempre que quiser."
                : "Escolha uma senha forte com pelo menos 8 caracteres."}
            </p>

            <form
              onSubmit={handleUpdatePassword}
              className="auth-form"
            >
              <label>
                {firstAccess ? "Sua nova senha" : "Nova senha"}
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Mínimo de 8 caracteres"
                />
              </label>

              <button className="auth-submit" disabled={busy}>
                {busy
                  ? "Salvando senha…"
                  : firstAccess
                    ? "Criar senha e acessar portal"
                    : "Salvar nova senha"}
                <span>↗</span>
              </button>
            </form>
          </>
        )}

        {view === "confirmation" && (
          <>
            <div className="auth-success-icon">✓</div>

            <h1>Confirme seu e-mail.</h1>

            <p className="auth-description">{notice}</p>

            <div className="auth-switch">
              <button
                onClick={() => {
                  clearFeedback();
                  setView("login");
                }}
              >
                Voltar para o login
              </button>
            </div>
          </>
        )}

        {view === "setup" && (
          <>
            <div className="auth-success-icon">✦</div>

            <h1>Vamos configurar sua agência.</h1>

            <p className="auth-description">
              Sua conta está autenticada, mas ainda não possui um workspace nem
              um convite de cliente associado. Informe o nome da agência para
              criar o primeiro ambiente.
            </p>

            <form onSubmit={handleCreateAgency} className="auth-form">
              <label>
                Nome da agência
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={agencyName}
                  onChange={(event) => setAgencyName(event.target.value)}
                  placeholder="Ex.: Axon Agência"
                />
              </label>

              <button className="auth-submit" disabled={busy}>
                {busy ? "Configurando workspace…" : "Criar agência e continuar"}
                <span>↗</span>
              </button>
            </form>

            <div className="auth-invite-note">
              Se você deveria acessar o portal de uma empresa, peça à agência
              para conferir se o convite foi enviado para este mesmo e-mail.
            </div>

            <div className="auth-switch">
              <button onClick={handleSignOut}>Sair desta conta</button>
            </div>
          </>
        )}

        {error && (
          <div className="auth-alert error" role="alert">
            {error}
          </div>
        )}

        {notice && view !== "confirmation" && (
          <div className="auth-alert success" role="status">
            {notice}
          </div>
        )}
      </section>

      <footer className="axon-auth-footer">
        <span>AXON CLIENT</span>
        <span>Um espaço por empresa. Acesso protegido.</span>
      </footer>

      <style jsx global>{authStyles}</style>
    </main>
  );
}

const authStyles = `
.axon-auth-page{--bg:#100C09;--panel:#1A1411;--line:#362B24;--text:#FBF6EF;--muted:#A79A8E;--orange:#FF7A18;--mint:#16D2A6;min-height:100vh;background:radial-gradient(ellipse at 5% 5%,#FF7A1815,transparent 32%),radial-gradient(ellipse at 100% 100%,#16D2A60D,transparent 30%),var(--bg);color:var(--text);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:36px 18px;font:15px Inter,system-ui,sans-serif;position:relative;overflow:hidden}
.axon-auth-page *{box-sizing:border-box}
.axon-auth-page .axon-brand-lockup{display:flex;align-items:center;gap:12px}
.axon-auth-page .axon-brand-type{display:flex;flex-direction:column;gap:4px}
.axon-auth-page .axon-brand-type strong{font:800 22px/1 "Bricolage Grotesque",Inter,sans-serif;letter-spacing:-.8px}
.axon-auth-page .axon-brand-type em{font-style:normal;color:var(--orange)}
.axon-auth-page .axon-brand-type small{font-size:9px;font-weight:700;letter-spacing:1.45px;color:var(--muted)}
.axon-auth-glow{position:absolute;width:370px;height:370px;border-radius:50%;filter:blur(110px);pointer-events:none;opacity:.12}
.auth-glow-one{background:var(--orange);top:-240px;left:-140px}
.auth-glow-two{background:var(--mint);right:-170px;bottom:-250px}
.axon-auth-header,.axon-auth-footer{width:min(100%,1020px);display:flex;justify-content:space-between;align-items:center;position:relative;z-index:1}
.axon-auth-header{margin-bottom:33px}
.auth-header-note{font-size:10px;letter-spacing:1.1px;color:var(--muted)}
.auth-header-note i{display:inline-block;width:7px;height:7px;background:var(--mint);border-radius:50%;margin-right:8px}
.axon-auth-card{width:min(100%,500px);background:linear-gradient(145deg,#1D1712,#17110E);border:1px solid #4A3728;border-radius:22px;padding:34px;box-shadow:0 28px 100px #0008;position:relative;z-index:1}
.auth-card-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:25px}
.auth-eyebrow{font-size:9px;font-weight:800;letter-spacing:1.6px;color:#FFB16F}
.auth-lock,.auth-success-icon{width:36px;height:36px;border-radius:11px;background:#16D2A617;border:1px solid #16D2A644;color:var(--mint);display:grid;place-items:center;font-size:17px}
.axon-auth-card h1{font:800 31px/1.1 "Bricolage Grotesque",Inter,sans-serif;letter-spacing:-1px;margin:0 0 9px}
.auth-description{font-size:14px;line-height:1.7;color:var(--muted);margin:0 0 25px}
.auth-form{display:grid;gap:16px}
.auth-form label{display:grid;gap:8px;color:#E0D4C8;font-size:13px;font-weight:650}
.auth-form input{width:100%;height:49px;border-radius:11px;border:1px solid var(--line);background:#100C09;color:var(--text);padding:0 14px;font:14px Inter,system-ui,sans-serif;outline:none}
.auth-form input::placeholder{color:#6D6158}
.auth-form input:focus{border-color:var(--orange);box-shadow:0 0 0 3px #FF7A1820}
.auth-forgot{border:0;background:transparent;color:#FFA04D;font-size:12px;font-weight:700;justify-self:end;margin-top:-5px;cursor:pointer}
.auth-submit{min-height:49px;border-radius:11px;border:1px solid #FFA04D;background:var(--orange);color:#1B1008;font-size:14px;font-weight:800;display:flex;align-items:center;justify-content:center;gap:11px;cursor:pointer;margin-top:3px}
.auth-submit:hover{background:#FFA04D}
.auth-submit:disabled{opacity:.6;cursor:wait}
.auth-submit span{font-size:17px}
.auth-switch{border-top:1px solid var(--line);margin-top:22px;padding-top:18px;text-align:center;color:var(--muted);font-size:12px}
.auth-switch button{border:0;background:transparent;color:#FFA04D;font-weight:750;font-size:12px;cursor:pointer}
.auth-invite-note{margin-top:17px;padding:12px 13px;border:1px solid #16D2A633;background:#16D2A60B;border-radius:10px;color:#A7BDB4;font-size:11px;line-height:1.6}
.auth-alert{padding:12px 13px;border-radius:10px;margin-top:15px;font-size:12px;line-height:1.55}
.auth-alert.error{background:#E04A3F14;border:1px solid #E04A3F66;color:#FFB2AB}
.auth-alert.success{background:#16D2A612;border:1px solid #16D2A644;color:#9BE8D2}
.auth-success-icon{width:43px;height:43px;font-size:20px;margin-bottom:17px}
.axon-auth-footer{margin-top:26px;color:#6D6158;font-size:10px;letter-spacing:.7px}
.axon-auth-footer span:first-child{font-weight:800;letter-spacing:1.3px}

@media(max-width:560px){
  .axon-auth-page{justify-content:flex-start;padding:26px 15px}
  .axon-auth-header{margin-bottom:24px}
  .auth-header-note{display:none}
  .axon-auth-card{padding:25px 19px;border-radius:18px}
  .axon-auth-card h1{font-size:27px}
  .auth-description{font-size:13px}
  .axon-auth-footer{font-size:9px;gap:18px}
  .axon-auth-footer span:last-child{text-align:right}
}

/* AXON CLIENT — REFINAMENTO VISUAL */
.axon-auth-page {
  background:
    radial-gradient(ellipse at 12% 18%, #FF7A1820, transparent 34%),
    radial-gradient(ellipse at 88% 82%, #16D2A614, transparent 34%),
    linear-gradient(135deg, #100C09 0%, #15100D 55%, #100C09 100%);
}

.axon-auth-card {
  max-width: 520px;
  padding: 40px;
  border: 1px solid #57402E;
  border-radius: 24px;
  background: linear-gradient(145deg, #211912 0%, #18120E 55%, #15100D 100%);
  box-shadow:
    0 35px 100px #000A,
    0 0 0 1px #FFFFFF06,
    inset 0 1px 0 #FFFFFF0A;
}

.auth-card-top {
  padding-bottom: 20px;
  border-bottom: 1px solid #FFFFFF12;
}

.axon-auth-card h1 {
  font-size: 34px;
  letter-spacing: -1.3px;
  line-height: 1.12;
}

.auth-description {
  color: #B8AA9D;
  line-height: 1.75;
}

.auth-form {
  gap: 19px;
}

.auth-form label {
  gap: 9px;
  font-size: 13px;
  letter-spacing: .15px;
}

.auth-form input {
  height: 53px;
  padding: 0 16px;
  border: 1px solid #45372B;
  border-radius: 12px;
  background: #100C09;
  transition: border-color .2s ease, box-shadow .2s ease, background .2s ease;
}

.auth-form input:hover {
  border-color: #806044;
  background: #120D0A;
}

.auth-form input:focus {
  border-color: #FF7A18;
  box-shadow: 0 0 0 4px #FF7A181A;
}

.auth-submit {
  min-height: 53px;
  border-radius: 12px;
  box-shadow: 0 8px 24px #FF7A1825;
  transition: transform .2s ease, background .2s ease, box-shadow .2s ease;
}

.auth-submit:hover {
  transform: translateY(-1px);
  box-shadow: 0 12px 30px #FF7A1835;
}

.auth-switch {
  margin-top: 25px;
  padding-top: 21px;
}

.auth-invite-note {
  padding: 15px;
  border-radius: 12px;
  line-height: 1.7;
  background: linear-gradient(120deg, #16D2A610, #16D2A604);
}

.auth-header-note {
  font-weight: 700;
}

@media (min-width: 1100px) {
  .axon-auth-card {
    padding: 44px;
  }
}

@media (max-width: 560px) {
  .axon-auth-card {
    padding: 26px 20px;
    border-radius: 19px;
  }

  .axon-auth-card h1 {
    font-size: 28px;
  }
}
/* AXON CLIENT — access experience finishing */
.axon-auth-page {
  min-height: 100vh;
  min-height: 100dvh;
  padding-top: max(26px, env(safe-area-inset-top, 0px));
  padding-bottom: max(24px, env(safe-area-inset-bottom, 0px));
}
.axon-auth-header,
.axon-auth-footer { gap: 18px; }
.axon-auth-card {
  width: min(100%, 520px);
  box-shadow: 0 30px 100px rgba(0,0,0,.52), inset 0 1px 0 rgba(255,255,255,.045);
}
.axon-auth-card button:focus-visible,
.axon-auth-card input:focus-visible {
  outline: 2px solid #FFB16F;
  outline-offset: 3px;
}
.axon-auth-card button:disabled { cursor: wait; }
.auth-alert { overflow-wrap: anywhere; }
.auth-invite-note strong { color: #e8f7f0; overflow-wrap: anywhere; }
@media (max-width: 560px) {
  .axon-auth-page {
    min-height: 100dvh;
    justify-content: flex-start;
    padding: max(22px, env(safe-area-inset-top, 0px)) 14px max(22px, env(safe-area-inset-bottom, 0px));
  }
  .axon-auth-header { margin-bottom: 20px; }
  .axon-auth-card { width: 100%; }
  .axon-auth-footer { align-items: flex-start; }
  .axon-auth-footer span:last-child { max-width: 62%; }
}
@media (max-width: 360px) {
  .axon-auth-card { padding-inline: 16px; }
  .axon-auth-card h1 { font-size: 25px; }
  .axon-auth-footer { font-size: 8px; }
}
@media (prefers-reduced-motion: reduce) {
  .axon-auth-page *,
  .axon-auth-page *::before,
  .axon-auth-page *::after { transition: none !important; }
}
`;
