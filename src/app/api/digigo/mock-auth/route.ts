import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const txId = url.searchParams.get('txId') || '';
  const invoiceId = url.searchParams.get('invoiceId') || '';
  const hash = url.searchParams.get('hash') || '';

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>TunTrust DigiGo - Environnement de Test (Sandbox)</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: #0f172a;
      color: #f8fafc;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      margin: 0;
      padding: 16px;
    }
    .card {
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 16px;
      padding: 32px;
      max-width: 500px;
      width: 100%;
      text-align: center;
      box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.5);
    }
    .badge {
      display: inline-block;
      background: rgba(6, 182, 212, 0.15);
      color: #22d3ee;
      border: 1px solid rgba(6, 182, 212, 0.3);
      padding: 4px 12px;
      border-radius: 9999px;
      font-size: 12px;
      font-weight: 600;
      margin-bottom: 16px;
    }
    h1 {
      font-size: 20px;
      margin: 0 0 8px;
    }
    p {
      font-size: 13px;
      color: #94a3b8;
      line-height: 1.5;
      margin: 0 0 20px;
    }
    .steps {
      background: rgba(15, 23, 42, 0.8);
      border: 1px solid #334155;
      border-radius: 10px;
      padding: 14px;
      text-align: left;
      font-size: 12px;
      color: #cbd5e1;
      margin-bottom: 20px;
      line-height: 1.6;
    }
    .steps strong {
      color: #38bdf8;
    }
    .info {
      background: #0f172a;
      border: 1px solid #334155;
      border-radius: 8px;
      padding: 12px;
      text-align: left;
      font-family: monospace;
      font-size: 11px;
      margin-bottom: 24px;
      color: #cbd5e1;
      word-break: break-all;
    }
    .btn {
      background: #0891b2;
      color: white;
      border: none;
      padding: 10px 20px;
      border-radius: 8px;
      font-weight: 600;
      font-size: 13px;
      cursor: pointer;
    }
    .btn:hover {
      background: #06b6d4;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">TunTrust DigiGo · Simulation Sandbox</div>
    <h1>Autorisation de Signature</h1>
    <p>Cette page simule le portail d'autorisation officiel TunTrust DigiGo.</p>
    
    <div class="steps">
      <div><strong>1. Identifiants soumis :</strong> Les identifiants du signataire (PIN) ont été vérifiés.</div>
      <div><strong>2. Déclenchement OTP :</strong> L'envoi du code SMS est déclenché par DigiGo suite à cette soumission.</div>
      <div><strong>3. Scellement :</strong> Saisissez le code OTP dans l'application pour finaliser la signature.</div>
    </div>

    <div class="info">
      <div><strong>Facture :</strong> #${invoiceId}</div>
      <div><strong>ID Transaction :</strong> ${txId}</div>
      <div><strong>Hash doc SHA-256 :</strong> ${hash.slice(0, 28)}...</div>
    </div>
    
    <button class="btn" onclick="window.close()">Fermer la fenêtre</button>
  </div>
</body>
</html>`;

  return new NextResponse(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
