import { useNavigate } from 'react-router-dom';
import './aiTrading.css';

const SITE = 'https://godbotia.vercel.app';
const WA1 = '237672161969';
const WA2 = '237694481723';
const WA_TEXT = encodeURIComponent("Bonjour, je veux utiliser God Bot (j'étais sur AI Trading / je suis nouveau).");

const POINTS = [
  ['🤖', 'Trading automatique d’options BTC', 'God Bot place chaque jour des spreads sur Bybit, avec protection et garde de prêt.'],
  ['🔒', 'Votre argent reste chez vous', 'Le capital reste sur VOTRE compte Bybit. God Bot ne peut pas retirer vos fonds.'],
  ['📈', '~2,4 USDT par jour gagnant / 100 USDT', 'Environ 20 jours gagnants sur 30 (modèle). Résultats passés ≠ garantie.'],
  ['🤝', 'Partage 65 / 35', 'Vous gardez 65 % des gains. Perte du jour remboursée. +1 % par filleul (max 15).'],
];

export const GodBot = () => {
  const navigate = useNavigate();
  return (
    <div className="stack">
      <h1 className="screen-title">God Bot</h1>

      <div className="bot-hero" style={{ paddingBottom: 'var(--space-large)' }}>
        <div className="bot-hero__badge">⚡ AI Trading devient God Bot</div>
        <p style={{ marginTop: 10, lineHeight: 1.5 }}>
          Notre robot de trading évolue. Connectez votre compte Bybit et laissez God Bot travailler pour vous.
        </p>
      </div>

      <div className="card" style={{ padding: 'var(--space-medium)', borderLeft: '4px solid #25D366' }}>
        <b>Vous utilisiez AI Trading ?</b>
        <p style={{ margin: '6px 0 12px', lineHeight: 1.5 }}>
          Écrivez-nous sur WhatsApp : votre solde vous sera remboursé sur votre compte Bybit pour utiliser God Bot.
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <a className="btn btn--primary" style={{ background: '#25D366' }} href={`https://wa.me/${WA1}?text=${WA_TEXT}`} target="_blank" rel="noopener noreferrer">
            WhatsApp +237 672 16 19 69
          </a>
          <a className="btn btn--primary" style={{ background: '#25D366' }} href={`https://wa.me/${WA2}?text=${WA_TEXT}`} target="_blank" rel="noopener noreferrer">
            WhatsApp +237 694 48 17 23
          </a>
        </div>
      </div>

      <div className="card" style={{ padding: 'var(--space-medium)' }}>
        {POINTS.map(([icon, title, txt]) => (
          <div key={title} style={{ display: 'flex', gap: 12, padding: '10px 0' }}>
            <div style={{ fontSize: 24 }}>{icon}</div>
            <div>
              <b>{title}</b>
              <div style={{ opacity: 0.8, marginTop: 2 }}>{txt}</div>
            </div>
          </div>
        ))}
      </div>

      <a className="btn btn--primary" href={SITE} target="_blank" rel="noopener noreferrer" style={{ textAlign: 'center', textDecoration: 'none' }}>
        Découvrir God Bot →
      </a>
      <button type="button" className="btn btn--ghost" onClick={() => navigate('/ai-trading/mining')}>
        ⛏️ Minage
      </button>
    </div>
  );
};
