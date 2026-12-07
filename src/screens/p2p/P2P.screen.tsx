import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { appRootStore } from '../../stores/root.store';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { ToastService } from '../../services/toast.service';
import {
  p2pApi, Book, Account, Order, Trade, Cashflow, Config, PaymentMethod,
  fmtXaf, fmtUsdt, floor2, parseNum, simulateMarket, STATUS_LABEL,
} from './p2p.api';
import './p2p.css';

// ── P2P USDT / XAF ────────────────────────────────────────────────────────
// Un carnet d'ordres : les vendeurs d'USDT et les acheteurs payant en XAF y
// placent des ordres limites ou au marche, et le serveur les fait
// correspondre par prix puis par anciennete.

type Side = 'buy' | 'sell';
type OType = 'limit' | 'market';
type Dialog = null | 'transfer' | 'deposit' | 'withdraw' | 'usdt';

const MARKET_POLL = 4000;
const MINE_POLL = 10000;

export const P2P = observer(() => {
  const userId: string | undefined = (appRootStore as any).authStore.user?.id;
  const userCountry = (appRootStore as any).authStore.user?.countryId ?? null;

  const [book, setBook] = useState<Book | null>(null);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [config, setConfig] = useState<Config | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [openOrders, setOpenOrders] = useState<Order[]>([]);
  const [doneOrders, setDoneOrders] = useState<Order[]>([]);
  const [myTrades, setMyTrades] = useState<Trade[]>([]);
  const [cashflows, setCashflows] = useState<Cashflow[]>([]);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);

  const [side, setSide] = useState<Side>('buy');
  const [otype, setOtype] = useState<OType>('limit');
  const [price, setPrice] = useState('');
  const [qty, setQty] = useState('');
  const [budget, setBudget] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'open' | 'done' | 'trades' | 'cash'>('open');
  const [dialog, setDialog] = useState<Dialog>(null);
  const priceTouched = useRef(false);

  const loadMarket = useCallback(async () => {
    const d = await p2pApi.market();
    if (!d) return;
    setBook(d.p2pBook);
    setTrades(d.p2pTrades || []);
    setConfig(d.p2pConfig);
  }, []);

  const loadMine = useCallback(async () => {
    if (!userId) return;
    const d = await p2pApi.mine(userId);
    if (!d) return;
    setAccount(d.p2pAccount);
    setOpenOrders(d.open || []);
    setDoneOrders(d.done || []);
    setMyTrades(d.p2pMyTrades || []);
    setCashflows(d.p2pMyCashflows || []);
  }, [userId]);

  useEffect(() => {
    loadMarket();
    loadMine();
    p2pApi.paymentMethods().then(setMethods);
    const a = setInterval(() => document.visibilityState === 'visible' && loadMarket(), MARKET_POLL);
    const b = setInterval(() => document.visibilityState === 'visible' && loadMine(), MINE_POLL);
    return () => { clearInterval(a); clearInterval(b); };
  }, [loadMarket, loadMine]);

  // Le prix propose par defaut : le meilleur prix d'en face, tant que
  // l'utilisateur n'a rien tape.
  useEffect(() => {
    if (priceTouched.current || !book) return;
    const ref = side === 'buy' ? book.asks[0]?.price ?? book.bids[0]?.price : book.bids[0]?.price ?? book.asks[0]?.price;
    const p = ref ?? book.lastPrice;
    if (p) setPrice(String(p));
  }, [book, side]);

  const p = Math.round(parseNum(price));
  const q = floor2(parseNum(qty));
  const b = Math.floor(parseNum(budget));
  const fee = config ? config.takerFee : 0;

  const sim = useMemo(() => {
    if (otype !== 'market' || !book) return null;
    if (side === 'buy') return b > 0 ? simulateMarket(book, 'buy', b) : null;
    return q > 0 ? simulateMarket(book, 'sell', q) : null;
  }, [otype, side, book, b, q]);

  const limitTotal = otype === 'limit' && p > 0 && q > 0 ? Math.ceil(p * q - 1e-7) : 0;
  // Un ordre limite qui croise le carnet s'execute tout de suite, au prix d'en face.
  const crosses = otype === 'limit' && p > 0 && book
    ? side === 'buy' ? book.asks[0] && p >= book.asks[0].price : book.bids[0] && p <= book.bids[0].price
    : false;
  const spread = book?.asks[0] && book?.bids[0] ? book.asks[0].price - book.bids[0].price : null;

  const setPercent = (pct: number) => {
    if (!account) return;
    if (side === 'sell') {
      setQty(String(floor2(account.usdt * pct)));
    } else if (otype === 'market') {
      setBudget(String(Math.floor(account.xaf * pct)));
    } else if (p > 0) {
      setQty(String(floor2((account.xaf * pct) / p)));
    }
  };

  const pickLevel = (lv: number) => {
    priceTouched.current = true;
    setOtype('limit');
    setPrice(String(lv));
  };

  const submit = async () => {
    if (!userId) return;
    if (config && !config.open) return ToastService.show('Le P2P est fermé pour le moment.', ToastService.ERROR);
    const v: any = { userId, side, type: otype };
    if (otype === 'limit') {
      if (!(p > 0)) return ToastService.show('Indiquez un prix en XAF pour 1 USDT.', ToastService.ERROR);
      if (!(q > 0)) return ToastService.show('Indiquez la quantité d\'USDT.', ToastService.ERROR);
      v.price = p;
      v.quantity = q;
    } else if (side === 'buy') {
      if (!(b > 0)) return ToastService.show('Indiquez le montant en XAF à dépenser.', ToastService.ERROR);
      v.xafBudget = b;
    } else {
      if (!(q > 0)) return ToastService.show('Indiquez la quantité d\'USDT à vendre.', ToastService.ERROR);
      v.quantity = q;
    }
    setBusy(true);
    const r = await p2pApi.place(v);
    setBusy(false);
    if (!r) return;
    const got = r.trades.reduce((s: number, t: Trade) => s + t.quantity, 0);
    if (r.order.type === 'market') {
      ToastService.show(`${side === 'buy' ? 'Acheté' : 'Vendu'} ${fmtUsdt(got)} USDT au prix moyen de ${fmtXaf(r.order.avgPrice)} XAF.`, ToastService.SUCCESS);
    } else if (r.order.status === 'filled') {
      ToastService.show(`Ordre exécuté : ${fmtUsdt(got)} USDT au prix moyen de ${fmtXaf(r.order.avgPrice)} XAF.`, ToastService.SUCCESS);
    } else if (got > 0) {
      ToastService.show(`${fmtUsdt(got)} USDT exécutés tout de suite ; le reste attend dans le carnet.`, ToastService.SUCCESS);
    } else {
      ToastService.show('Ordre placé dans le carnet.', ToastService.SUCCESS);
    }
    setQty('');
    setBudget('');
    loadMarket();
    loadMine();
  };

  const cancel = async (o: Order) => {
    if (!userId) return;
    const r = await p2pApi.cancel(userId, o.id);
    if (r) {
      ToastService.show('Ordre annulé, les fonds sont rendus.', ToastService.SUCCESS);
      loadMarket();
      loadMine();
    }
  };

  const maxAsk = Math.max(1, ...(book?.asks || []).map(l => l.quantity));
  const maxBid = Math.max(1, ...(book?.bids || []).map(l => l.quantity));
  const asks = [...(book?.asks || [])].slice(0, 12).reverse();
  const bids = (book?.bids || []).slice(0, 12);

  return (
    <div className="p2p">
      <header className="p2p-head">
        <div>
          <h1 className="screen-title" style={{ margin: 0 }}>P2P · USDT / XAF</h1>
          <p className="p2p-sub">Achetez et vendez des USDT en francs CFA, au prix fixé par les utilisateurs.</p>
        </div>
        <div className="p2p-ticker">
          <div className="p2p-ticker__price">
            {book?.lastPrice ? fmtXaf(book.lastPrice) : '—'} <small>XAF</small>
          </div>
          {book?.change24h != null ? (
            <span className={`p2p-chip ${book.change24h >= 0 ? 'is-up' : 'is-down'}`}>
              {book.change24h >= 0 ? '+' : ''}{book.change24h.toFixed(2)} %
            </span>
          ) : null}
          <dl className="p2p-stats">
            <div><dt>Haut 24 h</dt><dd>{fmtXaf(book?.high24h)}</dd></div>
            <div><dt>Bas 24 h</dt><dd>{fmtXaf(book?.low24h)}</dd></div>
            <div><dt>Volume 24 h</dt><dd>{fmtUsdt(book?.volume24h ?? 0, 0)} USDT</dd></div>
          </dl>
        </div>
      </header>

      {config && !config.open ? <div className="p2p-alert">Le P2P est fermé pour le moment : vous pouvez consulter le carnet et annuler vos ordres.</div> : null}

      <section className="p2p-balances">
        <div className="p2p-bal">
          <span className="p2p-bal__label">USDT P2P</span>
          <strong>{fmtUsdt(account?.usdt)}</strong>
          {account?.usdtLocked ? <span className="p2p-bal__locked">{fmtUsdt(account.usdtLocked)} dans vos ordres</span> : null}
        </div>
        <div className="p2p-bal">
          <span className="p2p-bal__label">Francs CFA</span>
          <strong>{fmtXaf(account?.xaf)} <small>XAF</small></strong>
          {account?.xafLocked ? <span className="p2p-bal__locked">{fmtXaf(account.xafLocked)} XAF dans vos ordres</span> : null}
        </div>
        <div className="p2p-bal__actions">
          <Button variant="secondary" onClick={() => setDialog('deposit')}>Déposer XAF</Button>
          <Button variant="ghost" onClick={() => setDialog('withdraw')}>Retirer XAF</Button>
          <Button variant="ghost" onClick={() => setDialog('usdt')}>Retirer USDT</Button>
          <Button variant="ghost" onClick={() => setDialog('transfer')}>Transférer USDT</Button>
        </div>
      </section>

      <div className="p2p-grid">
        <section className="p2p-card p2p-book" aria-label="Carnet d'ordres">
          <div className="p2p-card__title">Carnet d'ordres</div>
          <div className="p2p-book__cols"><span>Prix (XAF)</span><span>USDT</span><span>Total (XAF)</span></div>
          <div className="p2p-book__side">
            {asks.length ? asks.map(l => (
              <button key={`a${l.price}`} type="button" className="p2p-row is-ask" onClick={() => pickLevel(l.price)}>
                <span className="p2p-row__bar" style={{ width: `${(l.quantity / maxAsk) * 100}%` }} />
                <span className="p2p-row__price">{fmtXaf(l.price)}</span>
                <span>{fmtUsdt(l.quantity)}</span>
                <span>{fmtXaf(l.price * l.quantity)}</span>
              </button>
            )) : <div className="p2p-empty">Aucun vendeur pour l'instant</div>}
          </div>
          <div className="p2p-book__mid">
            <strong>{book?.lastPrice ? fmtXaf(book.lastPrice) : '—'}</strong>
            {spread != null ? <span>écart {fmtXaf(spread)} XAF</span> : null}
          </div>
          <div className="p2p-book__side">
            {bids.length ? bids.map(l => (
              <button key={`b${l.price}`} type="button" className="p2p-row is-bid" onClick={() => pickLevel(l.price)}>
                <span className="p2p-row__bar" style={{ width: `${(l.quantity / maxBid) * 100}%` }} />
                <span className="p2p-row__price">{fmtXaf(l.price)}</span>
                <span>{fmtUsdt(l.quantity)}</span>
                <span>{fmtXaf(l.price * l.quantity)}</span>
              </button>
            )) : <div className="p2p-empty">Aucun acheteur pour l'instant</div>}
          </div>
        </section>

        <section className="p2p-card p2p-form" aria-label="Passer un ordre">
          <div className="p2p-sides" role="tablist">
            <button type="button" role="tab" aria-selected={side === 'buy'} className={`p2p-side is-buy ${side === 'buy' ? 'is-active' : ''}`} onClick={() => { setSide('buy'); priceTouched.current = false; }}>Acheter</button>
            <button type="button" role="tab" aria-selected={side === 'sell'} className={`p2p-side is-sell ${side === 'sell' ? 'is-active' : ''}`} onClick={() => { setSide('sell'); priceTouched.current = false; }}>Vendre</button>
          </div>
          <div className="p2p-types">
            <button type="button" className={otype === 'limit' ? 'is-active' : ''} onClick={() => setOtype('limit')}>Limite</button>
            <button type="button" className={otype === 'market' ? 'is-active' : ''} onClick={() => setOtype('market')}>Au marché</button>
          </div>

          <div className="p2p-avail">
            Disponible : {side === 'buy' ? `${fmtXaf(account?.xaf)} XAF` : `${fmtUsdt(account?.usdt)} USDT`}
          </div>

          {otype === 'limit' ? (
            <>
              <Input label="Prix (XAF pour 1 USDT)" inputMode="numeric" value={price} onChange={e => { priceTouched.current = true; setPrice(e.target.value); }} />
              <Input label="Quantité (USDT)" inputMode="decimal" value={qty} onChange={e => setQty(e.target.value)} />
            </>
          ) : side === 'buy' ? (
            <Input label="Montant à dépenser (XAF)" inputMode="numeric" value={budget} onChange={e => setBudget(e.target.value)} />
          ) : (
            <Input label="Quantité à vendre (USDT)" inputMode="decimal" value={qty} onChange={e => setQty(e.target.value)} />
          )}

          <div className="p2p-pct">
            {[0.25, 0.5, 0.75, 1].map(x => (
              <button key={x} type="button" onClick={() => setPercent(x)}>{x * 100} %</button>
            ))}
          </div>

          <div className="p2p-summary">
            {otype === 'limit' ? (
              <>
                <div><span>{side === 'buy' ? 'Vous payez au plus' : 'Vous recevez au moins'}</span><strong>{fmtXaf(limitTotal)} XAF</strong></div>
                {crosses ? <p className="p2p-note">Ce prix croise le carnet : l'ordre s'exécute tout de suite au meilleur prix disponible, le reste attend.</p> : null}
              </>
            ) : sim ? (
              <>
                <div><span>{side === 'buy' ? 'Vous recevez environ' : 'Vous recevez environ'}</span>
                  <strong>{side === 'buy' ? `${fmtUsdt(sim.usdt)} USDT` : `${fmtXaf(sim.xaf)} XAF`}</strong></div>
                <div><span>Prix moyen estimé</span><strong>{fmtXaf(sim.avg)} XAF</strong></div>
                {!sim.complete ? <p className="p2p-note">Le carnet ne suffit pas pour tout le montant : le reste vous sera rendu.</p> : null}
              </>
            ) : (
              <p className="p2p-note">Un ordre au marché s'exécute tout de suite aux meilleurs prix du carnet.</p>
            )}
            {fee > 0 ? <div><span>Frais</span><strong>{(fee * 100).toFixed(2)} %</strong></div> : <div><span>Frais</span><strong>0 %</strong></div>}
          </div>

          <Button block loading={busy} className={side === 'buy' ? 'p2p-submit is-buy' : 'p2p-submit is-sell'} onClick={submit}>
            {side === 'buy' ? 'Acheter des USDT' : 'Vendre des USDT'}
          </Button>
        </section>

        <section className="p2p-card p2p-tape" aria-label="Derniers échanges">
          <div className="p2p-card__title">Derniers échanges</div>
          <div className="p2p-book__cols"><span>Prix</span><span>USDT</span><span>Heure</span></div>
          <div className="p2p-tape__list">
            {trades.length ? trades.map(t => (
              <div key={t.id} className="p2p-tape__row">
                <span className={t.takerSide === 'buy' ? 'is-up' : 'is-down'}>{fmtXaf(t.price)}</span>
                <span>{fmtUsdt(t.quantity)}</span>
                <span>{new Date(t.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
              </div>
            )) : <div className="p2p-empty">Aucun échange pour l'instant</div>}
          </div>
        </section>
      </div>

      <section className="p2p-card">
        <div className="p2p-tabs" role="tablist">
          {([['open', `Ordres ouverts (${openOrders.length})`], ['done', 'Historique'], ['trades', 'Mes échanges'], ['cash', 'Dépôts et retraits XAF']] as const).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-active' : ''} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
        <div className="p2p-table-wrap">
          {tab === 'open' || tab === 'done' ? (
            <table className="p2p-table">
              <thead><tr><th>Date</th><th>Sens</th><th>Type</th><th>Prix</th><th>Quantité</th><th>Exécuté</th><th>Prix moyen</th><th>Statut</th><th /></tr></thead>
              <tbody>
                {(tab === 'open' ? openOrders : doneOrders).map(o => (
                  <tr key={o.id}>
                    <td>{new Date(o.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</td>
                    <td className={o.side === 'buy' ? 'is-up' : 'is-down'}>{o.side === 'buy' ? 'Achat' : 'Vente'}</td>
                    <td>{o.type === 'limit' ? 'Limite' : 'Marché'}</td>
                    <td>{o.price ? fmtXaf(o.price) : '—'}</td>
                    <td>{o.quantity != null ? fmtUsdt(o.quantity) : `${fmtXaf(o.xafBudget)} XAF`}</td>
                    <td>{fmtUsdt(o.filled)}</td>
                    <td>{o.avgPrice ? fmtXaf(o.avgPrice) : '—'}</td>
                    <td>{STATUS_LABEL[o.status] || o.status}</td>
                    <td>{tab === 'open' ? <button type="button" className="p2p-link" onClick={() => cancel(o)}>Annuler</button> : null}</td>
                  </tr>
                ))}
                {!(tab === 'open' ? openOrders : doneOrders).length ? <tr><td colSpan={9} className="p2p-empty">Aucun ordre</td></tr> : null}
              </tbody>
            </table>
          ) : tab === 'trades' ? (
            <table className="p2p-table">
              <thead><tr><th>Date</th><th>Sens</th><th>Prix</th><th>USDT</th><th>XAF</th><th>Frais</th></tr></thead>
              <tbody>
                {myTrades.map(t => (
                  <tr key={t.id}>
                    <td>{new Date(t.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</td>
                    <td className={t.side === 'buy' ? 'is-up' : 'is-down'}>{t.side === 'buy' ? 'Achat' : 'Vente'}</td>
                    <td>{fmtXaf(t.price)}</td>
                    <td>{fmtUsdt(t.quantity)}</td>
                    <td>{fmtXaf(t.xaf)}</td>
                    <td>{t.fee ? (t.side === 'buy' ? `${fmtUsdt(t.fee, 4)} USDT` : `${fmtXaf(t.fee)} XAF`) : '0'}</td>
                  </tr>
                ))}
                {!myTrades.length ? <tr><td colSpan={6} className="p2p-empty">Aucun échange</td></tr> : null}
              </tbody>
            </table>
          ) : (
            <table className="p2p-table">
              <thead><tr><th>Date</th><th>Opération</th><th>Montant</th><th>Moyen</th><th>Statut</th></tr></thead>
              <tbody>
                {cashflows.map(c => (
                  <tr key={c.id}>
                    <td>{new Date(c.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</td>
                    <td>{c.kind === 'deposit' ? 'Dépôt' : 'Retrait'}</td>
                    <td>{c.currency === 'usdt' ? `${fmtUsdt(c.amount)} USDT` : `${fmtXaf(c.amount)} XAF`}</td>
                    <td style={{ whiteSpace: 'normal', wordBreak: 'break-all' }}>
                      {c.currency === 'usdt' ? `${c.network} · ${c.address}` : `${c.paymentMethod || '—'}${c.phone ? ` · ${c.phone}` : ''}`}
                    </td>
                    <td>{STATUS_LABEL[c.status] || c.status}{c.note ? <div className="p2p-muted">{c.note}</div> : null}</td>
                  </tr>
                ))}
                {!cashflows.length ? <tr><td colSpan={5} className="p2p-empty">Aucune opération</td></tr> : null}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {dialog === 'usdt' && userId ? (
        <UsdtWithdrawDialog userId={userId} config={config} account={account} onClose={() => setDialog(null)} onDone={loadMine} />
      ) : null}
      {dialog === 'transfer' && userId ? (
        <TransferDialog userId={userId} account={account} onClose={() => setDialog(null)} onDone={loadMine} />
      ) : null}
      {(dialog === 'deposit' || dialog === 'withdraw') && userId ? (
        <CashDialog
          kind={dialog}
          userId={userId}
          config={config}
          account={account}
          methods={methods.filter(m => !userCountry || !m.countryId || String(m.countryId) === String(userCountry))}
          onClose={() => setDialog(null)}
          onDone={loadMine}
        />
      ) : null}
    </div>
  );
});

// ── USDT entre le portefeuille principal et le compte P2P ──
const TransferDialog = ({ userId, account, onClose, onDone }: { userId: string; account: Account | null; onClose: () => void; onDone: () => void }) => {
  const { walletStore } = appRootStore as any;
  const main = (walletStore.wallets || []).find((w: any) => String(w?.crypto?.name || '').toUpperCase() === 'USDT');
  const [dir, setDir] = useState<'in' | 'out'>('in');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const max = dir === 'in' ? main?.balance ?? 0 : account?.usdt ?? 0;
  useEffect(() => { if (!walletStore.wallets?.length) walletStore.getWallets(false); }, [walletStore]);
  const go = async () => {
    const a = parseNum(amount);
    if (!(a > 0)) return ToastService.show('Indiquez un montant.', ToastService.ERROR);
    setBusy(true);
    const r = await p2pApi.transfer(userId, dir, a);
    setBusy(false);
    if (r) {
      ToastService.show(dir === 'in' ? 'USDT transférés vers votre compte P2P.' : 'USDT renvoyés vers votre portefeuille principal.', ToastService.SUCCESS);
      walletStore.getWallets(false);
      onDone();
      onClose();
    }
  };
  return (
    <Modal onClose={onClose} label="Transférer des USDT">
      <div className="stack">
        <h2>Transférer des USDT</h2>
        <div className="p2p-types">
          <button type="button" className={dir === 'in' ? 'is-active' : ''} onClick={() => setDir('in')}>Portefeuille → P2P</button>
          <button type="button" className={dir === 'out' ? 'is-active' : ''} onClick={() => setDir('out')}>P2P → Portefeuille</button>
        </div>
        <p className="p2p-muted" style={{ margin: 0 }}>
          {dir === 'in' ? 'Pour vendre des USDT, placez-les d\'abord sur votre compte P2P.' : 'Les USDT achetés reviennent dans votre portefeuille principal, pour le Marché, le robot ou un retrait.'}
        </p>
        <Input label={`Montant (max ${fmtUsdt(max)} USDT)`} inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} />
        <button type="button" className="p2p-link" onClick={() => setAmount(String(floor2(max)))}>Tout transférer</button>
        <Button block loading={busy} onClick={go}>Transférer</Button>
      </div>
    </Modal>
  );
};

// ── XAF : depot ou retrait par Mobile Money, valide par l'equipe ──
const CashDialog = ({ kind, userId, config, account, methods, onClose, onDone }: {
  kind: 'deposit' | 'withdraw'; userId: string; config: Config | null; account: Account | null; methods: PaymentMethod[]; onClose: () => void; onDone: () => void;
}) => {
  const [pm, setPm] = useState<string>(methods[0]?.id || '');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!pm && methods[0]) setPm(methods[0].id); }, [methods, pm]);
  const method = methods.find(m => m.id === pm);
  const min = kind === 'deposit' ? config?.minDeposit : config?.minWithdraw;
  const go = async () => {
    const a = Math.round(parseNum(amount));
    if (!pm) return ToastService.show('Choisissez un moyen de paiement.', ToastService.ERROR);
    if (!(a > 0)) return ToastService.show('Indiquez un montant.', ToastService.ERROR);
    if (kind === 'withdraw' && code.trim().length < 6) return ToastService.show('Saisissez le code reçu par email.', ToastService.ERROR);
    setBusy(true);
    if (kind === 'withdraw' && !(await p2pApi.verifyCode(userId, code.trim()))) { setBusy(false); return; }
    const r = kind === 'deposit'
      ? await p2pApi.deposit({ userId, amount: a, paymentMethodId: pm, reference: reference.trim(), phone: phone.trim() || null })
      : await p2pApi.withdraw({ userId, amount: a, paymentMethodId: pm, phone: phone.trim() });
    setBusy(false);
    if (r) {
      ToastService.show(kind === 'deposit'
        ? 'Dépôt déclaré : il sera crédité après vérification (1 h à 72 h selon l\'opérateur).'
        : 'Retrait demandé : le montant est réservé et vous sera envoyé après vérification.', ToastService.SUCCESS);
      onDone();
      onClose();
    }
  };
  return (
    <Modal onClose={onClose} label={kind === 'deposit' ? 'Déposer des XAF' : 'Retirer des XAF'}>
      <div className="stack">
        <h2>{kind === 'deposit' ? 'Déposer des francs CFA' : 'Retirer des francs CFA'}</h2>
        <div className="p2p-types">
          {methods.map(m => (
            <button key={m.id} type="button" className={pm === m.id ? 'is-active' : ''} onClick={() => setPm(m.id)}>{m.name}</button>
          ))}
        </div>
        {kind === 'deposit' && method ? (
          <div className="p2p-info">
            <strong>Envoyez le montant à :</strong>
            <div style={{ whiteSpace: 'pre-wrap' }}>{method.informations}</div>
            <span className="p2p-muted">Puis déclarez-le ci-dessous avec la référence de la transaction reçue par SMS.</span>
          </div>
        ) : null}
        {kind === 'withdraw' ? <p className="p2p-muted" style={{ margin: 0 }}>Disponible : {fmtXaf(account?.xaf)} XAF</p> : null}
        <Input label={`Montant (XAF)${min ? ` · minimum ${fmtXaf(min)}` : ''}`} inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} />
        {kind === 'deposit' ? (
          <>
            <Input label="Référence (ID) de la transaction" value={reference} onChange={e => setReference(e.target.value)} />
            <Input label="Numéro qui a envoyé (facultatif)" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} />
          </>
        ) : (
          <>
            <Input label="Numéro Mobile Money qui recevra l'argent" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} />
            <EmailCode userId={userId} code={code} setCode={setCode} />
          </>
        )}
        <Button block loading={busy} onClick={go}>{kind === 'deposit' ? 'J\'ai envoyé, déclarer le dépôt' : 'Demander le retrait'}</Button>
      </div>
    </Modal>
  );
};

// ── Code de confirmation envoye par email, comme pour les retraits du portefeuille ──
const EmailCode = ({ userId, code, setCode }: { userId: string; code: string; setCode: (v: string) => void }) => {
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const send = async () => {
    setSending(true);
    const ok = await p2pApi.sendCode(userId);
    setSending(false);
    if (ok) {
      setSent(true);
      ToastService.show('Code envoyé par email (valable 10 minutes).', ToastService.SUCCESS);
    }
  };
  return (
    <div className="stack" style={{ gap: 6 }}>
      <Button variant="secondary" loading={sending} onClick={send}>{sent ? 'Renvoyer le code' : 'Recevoir le code par email'}</Button>
      <Input label="Code reçu par email" inputMode="numeric" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} />
    </div>
  );
};

// ── USDT : retrait direct depuis le compte P2P vers une adresse crypto ──
const UsdtWithdrawDialog = ({ userId, config, account, onClose, onDone }: {
  userId: string; config: Config | null; account: Account | null; onClose: () => void; onDone: () => void;
}) => {
  const [network, setNetwork] = useState<'TRC20' | 'BEP20'>('TRC20');
  const [address, setAddress] = useState('');
  const [amount, setAmount] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const max = account?.usdt ?? 0;
  const go = async () => {
    const a = floor2(parseNum(amount));
    if (!(a > 0)) return ToastService.show('Indiquez un montant.', ToastService.ERROR);
    if (address.trim().length < 20) return ToastService.show('Indiquez l\'adresse de destination.', ToastService.ERROR);
    if (code.trim().length < 6) return ToastService.show('Saisissez le code reçu par email.', ToastService.ERROR);
    setBusy(true);
    if (!(await p2pApi.verifyCode(userId, code.trim()))) { setBusy(false); return; }
    const r = await p2pApi.usdtWithdraw({ userId, amount: a, network, address: address.trim() });
    setBusy(false);
    if (r) {
      ToastService.show('Retrait demandé : les USDT sont réservés et vous seront envoyés après vérification.', ToastService.SUCCESS);
      onDone();
      onClose();
    }
  };
  return (
    <Modal onClose={onClose} label="Retirer des USDT">
      <div className="stack">
        <h2>Retirer des USDT</h2>
        <p className="p2p-muted" style={{ margin: 0 }}>
          Directement depuis votre compte P2P, sans passer par le portefeuille principal.
        </p>
        <div className="p2p-types">
          {(['TRC20', 'BEP20'] as const).map(n => (
            <button key={n} type="button" className={network === n ? 'is-active' : ''} onClick={() => setNetwork(n)}>
              {n === 'TRC20' ? 'TRC20 (Tron)' : 'BEP20 (BNB Chain)'}
            </button>
          ))}
        </div>
        <Input label={`Adresse USDT ${network}`} value={address} onChange={e => setAddress(e.target.value)} />
        <Input
          label={`Montant (disponible ${fmtUsdt(max)} USDT${config?.minUsdtWithdraw ? ` · minimum ${config.minUsdtWithdraw}` : ''})`}
          inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)}
        />
        <button type="button" className="p2p-link" onClick={() => setAmount(String(floor2(max)))}>Tout retirer</button>
        <p className="p2p-note">Vérifiez l'adresse et le réseau : un envoi sur une mauvaise adresse ne peut pas être récupéré.</p>
        <EmailCode userId={userId} code={code} setCode={setCode} />
        <Button block loading={busy} onClick={go}>Demander le retrait</Button>
      </div>
    </Modal>
  );
};