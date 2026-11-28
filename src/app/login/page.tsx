"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { criarCliente } from "@/lib/supabase/client";

type View = "login" | "signup" | "recovery" | "new-password" | "setup" | "client" | "confirmation";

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

  // Reaproveita uma sessão existente do mesmo projeto Supabase, caso
  // o proprietário já esteja autenticado no Axon Fidelidade.
  useEffect(() => {
    let active = true;
    const recoveryLink = window.location.hash.includes("type=recovery");
    if (recoveryLink) setView("new-password");

    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active || sessionError || !data.session || recoveryLink) return;
      identifyAccess().catch((cause) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Não foi possível identificar as permissões desta conta."
          );
        }
      });
    });
    return () => {
      active = false;
    };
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

    // O RLS permite que o usuário consulte sua própria associação.
    const { data: memberships, error: membershipError } = await supabase
      .from("axon_client_agency_members")
      .select("agency_id, role")
      .eq("user_id", auth.user.id)
      .limit(1);

    if (membershipError) throw membershipError;

    if (memberships?.length) {
      router.replace("/axon-client");
      return;
    }

    // Clientes consultam o próprio perfil por uma função segura,
    // sem acesso direto aos campos internos da tabela.
    const { data: profile, error: profileError } = await supabase.rpc(
      "axon_client_get_my_profile"
    );

    if (profileError) throw profileError;

    if (profile) {
      setView("client");
      return;
    }

    // Usuário autenticado, mas ainda sem agência ou vínculo de cliente.
    setView("setup");
  }

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();
    setBusy(true);

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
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
        email: email.trim(),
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
          "Enviamos uma confirmação para seu e-mail. Confirme o endereço e depois entre no Axon Client."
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

  async function handleRecovery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();
    setBusy(true);

    try {
      const { error: recoveryError } =
        await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/axon-client/login`
        });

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
    setBusy(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setNotice("Senha atualizada. Identificando seu acesso...");
      await identifyAccess();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar a senha.");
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
      // A assinatura da função pode usar um nome de parâmetro diferente.
      // O fallback tenta nomes comuns; uma chamada só é executada quando
      // o PostgREST reconhece o argumento da função.
      const argumentNames = [
        "p_name",
        "p_agency_name",
        "agency_name",
        "name"
      ];

      let created = false;
      let lastSignatureError = "";

      for (const argumentName of argumentNames) {
        const result = await supabase.rpc("axon_client_create_agency", {
          [argumentName]: cleanName
        });

        if (!result.error) {
          created = true;
          break;
        }

        const signatureMismatch =
          result.error.code === "PGRST202" ||
          result.error.message.toLowerCase().includes(
            "could not find the function"
          ) ||
          result.error.message.toLowerCase().includes("schema cache");

        if (!signatureMismatch) throw result.error;
        lastSignatureError = result.error.message;
      }

      if (!created) {
        throw new Error(
          "Não foi possível identificar o parâmetro da função de criação da agência. " +
            "Precisamos conferir a assinatura dessa função no Supabase. " +
            lastSignatureError
        );
      }

      setNotice("Agência criada. Abrindo seu workspace...");
      await identifyAccess();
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
    clearFeedback();
    setView("login");
    setBusy(false);
  }

  return (
    <main className="axon-auth-page">
      <div className="axon-auth-glow axon-auth-glow-one" />
      <div className="axon-auth-glow axon-auth-glow-two" />

      <header className="axon-auth-header">
        <div className="axon-auth-brand">
          <span className="axon-auth-mark">A</span>
          <span className="axon-auth-brand-copy">
            <strong>
              axon<span>client</span>
            </strong>
            <small>CLIENT OPERATING SYSTEM</small>
          </span>
        </div>
        <span className="axon-auth-header-note">
          WORKSPACE <i /> ACESSO SEGURO
        </span>
      </header>

      <section className="axon-auth-card">
        <div className="axon-auth-card-top">
          <span className="axon-auth-eyebrow">
            GESTÃO INTELIGENTE DE CLIENTES
          </span>
          <span className="axon-auth-lock">⌑</span>
        </div>

        {view === "login" && (
          <>
            <h1>Bem-vindo de volta.</h1>
            <p className="axon-auth-description">
              Entre no seu workspace para continuar de onde parou.
            </p>
            <form onSubmit={handleLogin} className="axon-auth-form">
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
                className="axon-auth-forgot"
                type="button"
                onClick={() => {
                  clearFeedback();
                  setView("recovery");
                }}
              >
                Esqueci minha senha
              </button>
              <button className="axon-auth-submit" disabled={busy}>
                {busy ? "Entrando..." : "Entrar no Axon Client"} <span>↗</span>
              </button>
            </form>
            <div className="axon-auth-switch">
              Ainda não tem uma conta?{" "}
              <button
                onClick={() => {
                  clearFeedback();
                  setView("signup");
                }}
              >
                Criar acesso
              </button>
            </div>
          </>
        )}

        {view === "signup" && (
          <>
            <h1>Crie seu acesso.</h1>
            <p className="axon-auth-description">
              Cadastre sua conta para iniciar um workspace. O acesso de cliente
              será vinculado por convite da agência.
            </p>
            <form onSubmit={handleSignup} className="axon-auth-form">
              <label>
                Nome completo
                <input
                  required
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
                  placeholder="voce@empresa.com.br"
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
              <button className="axon-auth-submit" disabled={busy}>
                {busy ? "Criando acesso..." : "Criar minha conta"} <span>↗</span>
              </button>
            </form>
            <div className="axon-auth-switch">
              Já tem uma conta?{" "}
              <button
                onClick={() => {
                  clearFeedback();
                  setView("login");
                }}
              >
                Fazer login
              </button>
            </div>
          </>
        )}

        {view === "recovery" && (
          <>
            <h1>Recuperar senha.</h1>
            <p className="axon-auth-description">
              Informe seu e-mail. Enviaremos um link para criar uma nova senha.
            </p>
            <form onSubmit={handleRecovery} className="axon-auth-form">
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
              <button className="axon-auth-submit" disabled={busy}>
                {busy ? "Enviando..." : "Enviar link de recuperação"}{" "}
                <span>↗</span>
              </button>
            </form>
            <div className="axon-auth-switch">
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
            <h1>Crie uma nova senha.</h1>
            <p className="axon-auth-description">
              Escolha uma senha forte com pelo menos 8 caracteres para recuperar seu acesso.
            </p>
            <form onSubmit={handleUpdatePassword} className="axon-auth-form">
              <label>
                Nova senha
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
              <button className="axon-auth-submit" disabled={busy}>
                {busy ? "Atualizando..." : "Salvar nova senha"} <span>↗</span>
              </button>
            </form>
          </>
        )}

        {view === "confirmation" && (
          <>
            <div className="axon-auth-success-icon">✉</div>
            <h1>Confira seu e-mail.</h1>
            <p className="axon-auth-description">{notice}</p>
            <div className="axon-auth-switch">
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
            <div className="axon-auth-success-icon">✦</div>
            <h1>Vamos configurar sua agência.</h1>
            <p className="axon-auth-description">
              Sua conta está autenticada, mas ainda não possui um workspace.
              Informe o nome da agência para criar o primeiro ambiente e
              vincular sua conta como proprietária.
            </p>
            <form onSubmit={handleCreateAgency} className="axon-auth-form">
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
              <button className="axon-auth-submit" disabled={busy}>
                {busy ? "Configurando workspace..." : "Criar agência e continuar"}{" "}
                <span>↗</span>
              </button>
            </form>
            <div className="axon-auth-note">
              A criação utiliza a função de segurança do Supabase. A conta
              autenticada será associada ao papel de proprietário.
            </div>
            <div className="axon-auth-switch">
              <button onClick={handleSignOut}>Sair desta conta</button>
            </div>
          </>
        )}

        {view === "client" && (
          <>
            <div className="axon-auth-success-icon">✓</div>
            <h1>Acesso de cliente reconhecido.</h1>
            <p className="axon-auth-description">
              Sua conta está vinculada a um cadastro de cliente. O portal
              individual será conectado na próxima etapa, com acesso aos seus
              projetos, entregas e mensagens.
            </p>
            <div className="axon-auth-note">
              Esta conta não recebe permissões administrativas da agência.
            </div>
            <div className="axon-auth-switch">
              <button onClick={handleSignOut}>Sair da conta</button>
            </div>
          </>
        )}

        {error && (
          <div className="axon-auth-alert error" role="alert">
            {error}
          </div>
        )}
        {notice && view !== "confirmation" && (
          <div className="axon-auth-alert success" role="status">
            {notice}
          </div>
        )}
      </section>

      <footer className="axon-auth-footer">
        <span>AXON CLIENT</span>
        <span>Autenticação gerenciada pelo Supabase</span>
      </footer>

      <style jsx global>{`
        .axon-auth-page {
          --auth-bg: #0b0e14;
          --auth-border: #2a3547;
          --auth-text: #f0f3f8;
          --auth-muted: #929eb0;
          min-height: 100vh;
          background: var(--auth-bg);
          color: var(--auth-text);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 30px 18px;
          position: relative;
          overflow: hidden;
          font-family: Inter, ui-sans-serif, system-ui, sans-serif;
        }
        .axon-auth-page * {
          box-sizing: border-box;
        }
        .axon-auth-glow {
          position: absolute;
          width: 430px;
          height: 430px;
          border-radius: 50%;
          filter: blur(100px);
          pointer-events: none;
          opacity: 0.17;
        }
        .axon-auth-glow-one {
          background: #6979ff;
          top: -230px;
          left: -100px;
        }
        .axon-auth-glow-two {
          background: #4d64b4;
          bottom: -270px;
          right: -120px;
        }
        .axon-auth-header {
          width: min(100%, 980px);
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 38px;
          position: relative;
          z-index: 1;
        }
        .axon-auth-brand {
          display: flex;
          align-items: center;
          gap: 11px;
        }
        .axon-auth-mark {
          width: 39px;
          height: 39px;
          border-radius: 11px;
          background: linear-gradient(145deg, #a8b1ff, #6879f3);
          display: grid;
          place-items: center;
          color: #111827;
          font: 800 22px Georgia;
          box-shadow: 0 5px 20px #6879f344;
        }
        .axon-auth-brand-copy {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .axon-auth-brand strong {
          font-size: 19px;
          letter-spacing: -0.8px;
        }
        .axon-auth-brand strong span {
          color: #a5afff;
        }
        .axon-auth-brand small {
          font-size: 8px;
          letter-spacing: 1.4px;
          color: #748198;
          font-weight: 700;
        }
        .axon-auth-header-note {
          font-size: 8px;
          letter-spacing: 1.1px;
          color: #7f8ca2;
        }
        .axon-auth-header-note i {
          display: inline-block;
          width: 5px;
          height: 5px;
          background: #60c99c;
          border-radius: 50%;
          margin: 0 6px 1px;
        }
        .axon-auth-card {
          width: min(100%, 450px);
          background: linear-gradient(145deg, #151e2b, #111822);
          border: 1px solid var(--auth-border);
          border-radius: 18px;
          padding: 30px;
          box-shadow: 0 26px 80px #0008;
          position: relative;
          z-index: 1;
        }
        .axon-auth-card-top {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 22px;
        }
        .axon-auth-eyebrow {
          font-size: 8px;
          letter-spacing: 1.5px;
          color: #9caaff;
          font-weight: 750;
        }
        .axon-auth-lock,
        .axon-auth-success-icon {
          width: 29px;
          height: 29px;
          display: grid;
          place-items: center;
          border-radius: 9px;
          background: #293454;
          color: #aebaff;
        }
        .axon-auth-card h1 {
          font-size: 25px;
          letter-spacing: -1px;
          margin: 0 0 8px;
          font-weight: 800;
        }
        .axon-auth-description {
          font-size: 11px;
          line-height: 1.65;
          color: var(--auth-muted);
          margin: 0 0 23px;
        }
        .axon-auth-form {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .axon-auth-form label {
          display: flex;
          flex-direction: column;
          gap: 7px;
          font-size: 10px;
          color: #c5cedc;
          font-weight: 600;
        }
        .axon-auth-form input {
          height: 43px;
          width: 100%;
          border: 1px solid #303c50;
          border-radius: 9px;
          background: #0c131d;
          color: #edf1f8;
          padding: 0 12px;
          font-size: 11px;
          outline: none;
          transition: 0.15s;
        }
        .axon-auth-form input:focus {
          border-color: #8795ff;
          box-shadow: 0 0 0 3px #8491ff19;
        }
        .axon-auth-form input::placeholder {
          color: #58677d;
        }
        .axon-auth-forgot {
          align-self: flex-end;
          background: none;
          border: 0;
          color: #aab5ff;
          font-size: 9px;
          padding: 0;
          cursor: pointer;
          margin-top: -5px;
        }
        .axon-auth-submit {
          min-height: 44px;
          border: 1px solid #99a4ff;
          border-radius: 9px;
          background: #8996ff;
          color: #12192a;
          font-weight: 750;
          font-size: 11px;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          cursor: pointer;
          transition: 0.15s;
          margin-top: 3px;
        }
        .axon-auth-submit:hover {
          background: #aab3ff;
          transform: translateY(-1px);
        }
        .axon-auth-submit:disabled {
          opacity: 0.6;
          cursor: wait;
          transform: none;
        }
        .axon-auth-submit span {
          font-size: 15px;
        }
        .axon-auth-switch {
          border-top: 1px solid #273244;
          margin-top: 20px;
          padding-top: 17px;
          text-align: center;
          font-size: 10px;
          color: #8794a8;
        }
        .axon-auth-switch button {
          border: 0;
          background: none;
          color: #abb6ff;
          font-size: 10px;
          font-weight: 700;
          cursor: pointer;
          margin-left: 3px;
        }
        .axon-auth-switch button:hover {
          color: #d4d9ff;
        }
        .axon-auth-alert {
          font-size: 10px;
          line-height: 1.55;
          padding: 11px 12px;
          border-radius: 9px;
          margin-top: 15px;
        }
        .axon-auth-alert.error {
          color: #ffb0b0;
          background: #5a25292c;
          border: 1px solid #864449;
        }
        .axon-auth-alert.success {
          color: #9be2bf;
          background: #1c543d38;
          border: 1px solid #3b7d60;
        }
        .axon-auth-success-icon {
          width: 39px;
          height: 39px;
          font-size: 18px;
          margin-bottom: 16px;
        }
        .axon-auth-note {
          font-size: 9px;
          line-height: 1.6;
          color: #9ba8bc;
          background: #1b2637;
          border: 1px solid #2e3c53;
          border-radius: 9px;
          padding: 11px 12px;
          margin-top: 14px;
        }
        .axon-auth-footer {
          width: min(100%, 980px);
          display: flex;
          justify-content: space-between;
          color: #5f6d82;
          font-size: 8px;
          letter-spacing: 0.7px;
          margin-top: 28px;
          position: relative;
          z-index: 1;
        }
        @media (max-width: 540px) {
          .axon-auth-header {
            margin-bottom: 25px;
          }
          .axon-auth-header-note {
            display: none;
          }
          .axon-auth-card {
            padding: 23px 19px;
          }
          .axon-auth-card h1 {
            font-size: 22px;
          }
          .axon-auth-footer {
            font-size: 7px;
          }
        }
      `}</style>
    </main>
  );
}
