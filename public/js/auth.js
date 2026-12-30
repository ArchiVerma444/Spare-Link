/* Auth — Supabase (Google OAuth). Requires public/js/config.js + supabase-js CDN. */
(function () {
  const cfg = window.LINK_CONFIG || {};
  const configured =
    cfg.SUPABASE_URL && !cfg.SUPABASE_URL.includes('YOUR_PROJECT') &&
    cfg.SUPABASE_ANON_KEY && !cfg.SUPABASE_ANON_KEY.includes('YOUR_');

  const client = configured && window.supabase
    ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY)
    : null;

  window.LinkAuth = {
    configured: !!client,
    client,

    async getSession() {
      if (!client) return null;
      const { data } = await client.auth.getSession();
      return data.session || null;
    },

    async getToken() {
      const session = await this.getSession();
      return session ? session.access_token : null;
    },

    async signIn(provider) {
      if (!client) throw new Error('Sign-in is temporarily unavailable. Please try again later.');
      const { error } = await client.auth.signInWithOAuth({
        provider, // 'google'
        options: { redirectTo: window.location.origin + '/signin.html' },
      });
      if (error) throw error;
    },

    async signOut() {
      // Tell the server first so the account shows as offline immediately.
      try {
        const token = await this.getToken();
        if (token) {
          await fetch('/api/presence', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ offline: true }),
            keepalive: true,
          });
        }
      } catch (_) { /* never block sign-out */ }
      if (client) await client.auth.signOut();
    },
  };
})();
