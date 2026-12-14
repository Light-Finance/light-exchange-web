import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useNavigate } from 'react-router-dom';
import gql from 'graphql-tag';
import { appRootStore } from '../../stores/root.store';
import { Service } from '../../services/service.service';
import { ToastService } from '../../services/toast.service';
import '../tutorials/learn.css';

// Coffre anti-quantique (miroir de l'ecran mobile). Le solde scelle quitte le
// portefeuille : ni retrait ni trade tant qu'il n'est pas descelle.

const VAULT_STATUS = gql`
  query vaultStatus($userId: ID!) {
    vaultStatus(userId: $userId) {
      wallets { walletId crypto network available sealed rateUsdt }
      moves { id crypto amount createdAt }
    }
  }
`;
const VAULT_SEAL = gql`
  mutation vaultSeal($userId: ID!, $walletId: ID!, $amount: Float!) { vaultSeal(userId: $userId, walletId: $walletId, amount: $amount) }
`;
const VAULT_UNSEAL = gql`
  mutation vaultUnseal($userId: ID!, $walletId: ID!, $amount: Float!) { vaultUnseal(userId: $userId, walletId: $walletId, amount: $amount) }
`;

interface IW { walletId: string; crypto: string; network: string; available: number; sealed: number; rateUsdt: number }
interface IS { wallets: IW[]; moves: { id: string; crypto: string; amount: number; createdAt: string }[] }

const fmt = (n: number) => (Math.round(n * 1e8) / 1e8).toString();

export const Vault = observer(() => {
  const navigate = useNavigate();
  const userId = appRootStore.authStore.user?.id;
  const [s, setS] = useState<IS | null>(null);
  const [sel, setSel] = useState<string>('');
  const [mode, setMode] = useState<'seal' | 'unseal'>('seal');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async (loader = false) => {
    if (!userId) return;
    const r: any = await Service.query({ userId }, VAULT_STATUS, loader);
    const v = r?.data?.vaultStatus;
    if (v) {
      setS(v);
      if (!sel && v.wallets[0]) setSel(v.wallets[0].walletId);
    }
  };
  useEffect(() => {
    load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const w = s?.wallets.find(x => x.walletId === sel);
  const max = w ? (mode === 'seal' ? w.available : w.sealed) : 0;
  const total = (s?.wallets ?? []).reduce((a, x) => a + x.sealed * x.rateUsdt, 0);

  const submit = async () => {
    const a = Number(amount.replace(',', '.'));
    if (!w || busy || !(a > 0)) return;
    if (a > max + 1e-9) {
      ToastService.show('Montant supérieur au solde', ToastService.ERROR);
      return;
    }
    setBusy(true);
    const r: any = await Service.mutation({ userId, walletId: w.walletId, amount: a }, mode === 'seal' ? VAULT_SEAL : VAULT_UNSEAL, true);
    setBusy(false);
    if (r?.data?.vaultSeal || r?.data?.vaultUnseal) {
      setAmount('');
      ToastService.show(mode === 'seal' ? `${fmt(a)} ${w.crypto} scellé dans le coffre` : `${fmt(a)} ${w.crypto} remis dans votre portefeuille`, ToastService.SUCCESS);
      load(false);
    }
  };

  return (
    <div className="stack">
      <button type="button" className="pr-back sh-back" onClick={() => navigate('/wallet')}>← Portefeuille</button>
      <h1 className="screen-title" style={{ marginTop: 0 }}>Coffre anti-quantique</h1>

      <section className="sh-hero">
        <strong>🛡️ Protégez vos cryptos des ordinateurs quantiques</strong>
        <p>
          Les cryptos scellées sont conservées sur des adresses froides dont la clé publique n'a jamais été révélée :
          même un ordinateur quantique ne peut pas la casser. Elles restent à vous : descellez quand vous voulez, sans frais.
        </p>
        <b>Total scellé : ≈ {total.toFixed(2)} USDT</b>
      </section>

      <div className="sh-chips">
        {(s?.wallets ?? []).map(x => (
          <button key={x.walletId} type="button" className={`sh-chip${x.walletId === sel ? ' is-on' : ''}`} onClick={() => setSel(x.walletId)}>
            {x.crypto}
          </button>
        ))}
      </div>

      {w ? (
        <>
          <div className="sh-row">
            <div className="sh-claim" style={{ flex: 1 }}>
              <span><small>Disponible</small>{fmt(w.available)} {w.crypto}</span>
            </div>
            <div className="sh-claim" style={{ flex: 1 }}>
              <span><small>🔒 Scellé</small>{fmt(w.sealed)} {w.crypto}</span>
            </div>
          </div>
          <div className="sh-row">
            <button type="button" className={`sh-chip${mode === 'seal' ? ' is-on' : ''}`} onClick={() => setMode('seal')}>Sceller</button>
            <button type="button" className={`sh-chip${mode === 'unseal' ? ' is-on' : ''}`} onClick={() => setMode('unseal')}>Desceller</button>
          </div>
          <div className="sh-row">
            <input className="sh-input" inputMode="decimal" placeholder={`Montant ${w.crypto}`} value={amount} onChange={e => setAmount(e.target.value)} />
            <button type="button" className="sh-btn sh-btn--ghost" style={{ flex: '0 0 auto' }} onClick={() => setAmount(fmt(max))}>Max</button>
          </div>
          <button type="button" className="sh-btn" disabled={busy || !amount} onClick={submit}>
            {mode === 'seal' ? '🔒 Sceller dans le coffre' : '🔓 Remettre dans mon portefeuille'}
          </button>
          <p className="ln-info">Les cryptos scellées ne peuvent pas être retirées ni tradées. Descellez-les d'abord : c'est instantané.</p>
        </>
      ) : (
        <p className="ln-info">Aucun portefeuille crypto pour l'instant.</p>
      )}

      {s?.moves.length ? (
        <>
          <h2 className="sh-h">Historique</h2>
          {s.moves.map(m => (
            <div key={m.id} className="sh-claim">
              <span>{m.amount > 0 ? '🔒 Scellé' : '🔓 Descellé'}<small>{new Date(m.createdAt).toLocaleString()}</small></span>
              <b>{fmt(Math.abs(m.amount))} {m.crypto}</b>
            </div>
          ))}
        </>
      ) : null}
    </div>
  );
});
