"use strict";

(() => {

    const DASHBOARD = "/nairobi-excellence/";

    const byId = id => document.getElementById(id);

    function init() {

        const form = byId("login-form");
        const language = byId("language-select");
        const identifier = byId("identifier");
        const password = byId("password");
        const submit = byId("submit");
        const status = byId("status");
        const toggle = byId("toggle-password");

        if (
            !form || !language || !identifier ||
            !password || !submit || !status || !toggle
        ) {
            return;
        }

        let busy = false;

        const text = (fr, en) =>
            language.value === "en" ? en : fr;

        function translate() {

            const lang = language.value === "en" ? "en" : "fr";

            document.documentElement.lang = lang;

            document.querySelectorAll("[data-fr][data-en]")
                .forEach(element => {
                    element.textContent = element.dataset[lang];
                });

            toggle.setAttribute(
                "aria-label",
                password.type === "password"
                    ? text("Afficher le mot de passe", "Show password")
                    : text("Masquer le mot de passe", "Hide password")
            );
        }

        // Seule la preference linguistique est conservee.

        try {
            const saved = sessionStorage.getItem(
                "edukai-nairobi-language"
            );

            if (saved === "fr" || saved === "en") {
                language.value = saved;
            }
        } catch {}

        language.addEventListener("change", () => {

            try {
                sessionStorage.setItem(
                    "edukai-nairobi-language",
                    language.value
                );
            } catch {}

            translate();
        });

        toggle.addEventListener("click", () => {

            password.type = password.type === "password"
                ? "text"
                : "password";

            translate();
        });

        // Les identifiants transitent uniquement vers notre API.

        async function request(path, options = {}) {

            const controller = new AbortController();

            const timeout = setTimeout(
                () => controller.abort(),
                60000
            );

            try {

                const response = await fetch("/api/v03" + path, {
                    ...options,
                    credentials: "same-origin",
                    cache: "no-store",
                    redirect: "error",
                    signal: controller.signal,
                    headers: {
                        Accept: "application/json",
                        ...(options.body
                            ? {"Content-Type": "application/json"}
                            : {})
                    }
                });

                if (!response.ok) {
                    throw new Error("REQUEST_FAILED");
                }

                return await response.json();

            } finally {
                clearTimeout(timeout);
            }
        }

        function validTeacher(result) {

            return result?.authenticated === true &&
                result.teacher?.role === "enseignant" &&
                Boolean(result.teacher.id_enseignant);
        }

        async function restoreSession() {

            submit.disabled = true;

            try {

                const session = await request("/session");

                if (validTeacher(session)) {
                    window.location.replace(DASHBOARD);
                    return;
                }

            } catch {
                // Une session absente ne donne aucun acces.
            }

            submit.disabled = false;
        }

        form.addEventListener("submit", async event => {

            event.preventDefault();

            if (busy) return;

            if (!identifier.value.trim() || !password.value) {
                status.textContent = text(
                    "Veuillez renseigner les deux champs.",
                    "Please complete both fields."
                );
                return;
            }

            busy = true;
            submit.disabled = true;

            status.textContent = text(
                "Connexion en cours...",
                "Signing in..."
            );

            try {

                const login = await request("/login", {
                    method: "POST",
                    body: JSON.stringify({
                        identifier: identifier.value.trim(),
                        password: password.value
                    })
                });

                password.value = "";

                if (!validTeacher(login)) {
                    throw new Error("AUTHENTICATION_NOT_CONFIRMED");
                }

                // Confirmer la session reelle et la meme identite.

                const session = await request("/session");

                if (
                    !validTeacher(session) ||
                    session.teacher.id_enseignant !==
                        login.teacher.id_enseignant
                ) {
                    throw new Error("SESSION_NOT_CONFIRMED");
                }

                status.textContent = text(
                    "Connexion reussie.",
                    "Successfully signed in."
                );

                window.location.replace(DASHBOARD);

            } catch {

                status.textContent = text(
                    "Connexion impossible. Verifiez vos identifiants.",
                    "Unable to sign in. Check your credentials."
                );

            } finally {

                password.value = "";
                password.type = "password";

                busy = false;
                submit.disabled = false;

                translate();
            }
        });

        translate();
        restoreSession();
    }

    if (document.readyState === "loading") {
        document.addEventListener(
            "DOMContentLoaded",
            init,
            {once: true}
        );
    } else {
        init();
    }

})();