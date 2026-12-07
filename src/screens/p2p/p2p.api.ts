import gql from 'graphql-tag';
import { Service } from '../../services/service.service';

// P2P USDT / XAF : un carnet d'ordres comme un marche spot. Le moteur est cote
// API (src/p2p/engine.js) ; cet ecran lit le carnet et place les ordres.

export interface Level { price: number; quantity: number; orders: number }
export interface Book {
  bids: Level[];
  asks: Level[];
  lastPrice: number | null;
  change24h: number | null;
  high24h: number | null;
  low24h: number | null;
  volume24h: number;
  volumeXaf24h: number;
  trades24h: number;
}
export interface Account { usdt: number; usdtLocked: number; xaf: number; xafLocked: number }
export interface Order {
  id: string;
  side: 'buy' | 'sell';
  type: 'limit' | 'market';
  price: number | null;
  quantity: number | null;
  xafBudget: number | null;
  filled: number;
  xafFilled: number;
  avgPrice: number | null;
  status: string;
  createdAt: string;
}
export interface Trade {
  id: string;
  price: number;
  quantity: number;
  xaf: number;
  takerSide: string;
  side: string | null;
  fee: number | null;
  createdAt: string;
}
export interface Cashflow {
  id: string;
  kind: 'deposit' | 'withdraw';
  currency: 'xaf' | 'usdt';
  network: string | null;
  address: string | null;
  amount: number;
  paymentMethod: string | null;
  phone: string | null;
  reference: string | null;
  status: string;
  note: string | null;
  createdAt: string;
}
export interface Config { makerFee: number; takerFee: number; minQty: number; minDeposit: number; minWithdraw: number; minUsdtWithdraw: number; open: boolean }
export interface PaymentMethod { id: string; name: string; informations: string; countryId: string | null }

const ORDER_FIELDS = 'id side type price quantity xafBudget filled xafFilled avgPrice status createdAt';
const TRADE_FIELDS = 'id price quantity xaf takerSide side fee createdAt';

const MARKET = gql`
  query p2pMarket {
    p2pBook(depth: 15) { bids { price quantity orders } asks { price quantity orders } lastPrice change24h high24h low24h volume24h volumeXaf24h trades24h }
    p2pTrades(limit: 30) { ${TRADE_FIELDS} }
    p2pConfig { makerFee takerFee minQty minDeposit minWithdraw minUsdtWithdraw open }
  }
`;
const MINE = gql`
  query p2pMine($userId: ID!) {
    p2pAccount(userId: $userId) { usdt usdtLocked xaf xafLocked }
    open: p2pMyOrders(userId: $userId, open: true) { ${ORDER_FIELDS} }
    done: p2pMyOrders(userId: $userId, open: false) { ${ORDER_FIELDS} }
    p2pMyTrades(userId: $userId) { ${TRADE_FIELDS} }
    p2pMyCashflows(userId: $userId) { id kind currency network address amount paymentMethod phone reference status note createdAt }
  }
`;
const PAYMENT_METHODS = gql`
  query p2pPaymentMethods {
    paymentMethodList { id name informations countryId }
  }
`;
const PLACE = gql`
  mutation p2pPlaceOrder($userId: ID!, $side: String!, $type: String!, $price: Int, $quantity: Float, $xafBudget: Float) {
    p2pPlaceOrder(userId: $userId, side: $side, type: $type, price: $price, quantity: $quantity, xafBudget: $xafBudget) {
      order { ${ORDER_FIELDS} }
      trades { ${TRADE_FIELDS} }
    }
  }
`;
const CANCEL = gql`
  mutation p2pCancelOrder($userId: ID!, $orderId: ID!) {
    p2pCancelOrder(userId: $userId, orderId: $orderId) { id status }
  }
`;
const TRANSFER = gql`
  mutation p2pTransfer($userId: ID!, $direction: String!, $amount: Float!) {
    p2pTransfer(userId: $userId, direction: $direction, amount: $amount) { usdt usdtLocked xaf xafLocked }
  }
`;
const DEPOSIT = gql`
  mutation p2pXafDeposit($userId: ID!, $amount: Float!, $paymentMethodId: ID!, $reference: String!, $phone: String) {
    p2pXafDeposit(userId: $userId, amount: $amount, paymentMethodId: $paymentMethodId, reference: $reference, phone: $phone) { id status }
  }
`;
const WITHDRAW = gql`
  mutation p2pXafWithdraw($userId: ID!, $amount: Float!, $paymentMethodId: ID!, $phone: String!) {
    p2pXafWithdraw(userId: $userId, amount: $amount, paymentMethodId: $paymentMethodId, phone: $phone) { id status }
  }
`;

const USDT_WITHDRAW = gql`
  mutation p2pUsdtWithdraw($userId: ID!, $amount: Float!, $network: String!, $address: String!) {
    p2pUsdtWithdraw(userId: $userId, amount: $amount, network: $network, address: $address) { id status }
  }
`;
const CODE_SEND = gql`
  mutation withdrawalCodeSend($userId: ID!) { withdrawalCodeSend(userId: $userId) }
`;
const CODE_VERIFY = gql`
  mutation withdrawalCodeVerify($userId: ID!, $code: String!) { withdrawalCodeVerify(userId: $userId, code: $code) }
`;

export const p2pApi = {
  usdtWithdraw: async (v: any) => (await Service.mutation(v, USDT_WITHDRAW) as any)?.data?.p2pUsdtWithdraw,
  sendCode: async (userId: string) => !!(await Service.mutation({ userId }, CODE_SEND) as any)?.data?.withdrawalCodeSend,
  verifyCode: async (userId: string, code: string) =>
    !!(await Service.mutation({ userId, code }, CODE_VERIFY) as any)?.data?.withdrawalCodeVerify,
  market: async () => (await Service.query({}, MARKET, false) as any)?.data,
  mine: async (userId: string) => (await Service.query({ userId }, MINE, false) as any)?.data,
  paymentMethods: async (): Promise<PaymentMethod[]> =>
    ((await Service.query({}, PAYMENT_METHODS, false) as any)?.data?.paymentMethodList || []),
  place: async (v: any) => (await Service.mutation(v, PLACE) as any)?.data?.p2pPlaceOrder,
  cancel: async (userId: string, orderId: string) => (await Service.mutation({ userId, orderId }, CANCEL) as any)?.data?.p2pCancelOrder,
  transfer: async (userId: string, direction: 'in' | 'out', amount: number) =>
    (await Service.mutation({ userId, direction, amount }, TRANSFER) as any)?.data?.p2pTransfer,
  deposit: async (v: any) => (await Service.mutation(v, DEPOSIT) as any)?.data?.p2pXafDeposit,
  withdraw: async (v: any) => (await Service.mutation(v, WITHDRAW) as any)?.data?.p2pXafWithdraw,
};

// ── Formats et calculs partages ──
export const fmtXaf = (n: number | null | undefined) =>
  n == null ? '—' : `${Math.round(n).toLocaleString('fr-FR')}`;
export const fmtUsdt = (n: number | null | undefined, d = 2) =>
  n == null ? '—' : n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const floor2 = (x: number) => Math.floor(x * 100 + 1e-7) / 100;
export const parseNum = (s: string) => parseFloat(String(s).replace(/\s/g, '').replace(',', '.'));

/**
 * Ce que donnerait un ordre au marche contre le carnet actuel.
 * Achat : budget en XAF -> USDT recus. Vente : USDT -> XAF recus.
 */
export const simulateMarket = (book: Book | null, side: 'buy' | 'sell', amount: number) => {
  const levels = side === 'buy' ? book?.asks || [] : book?.bids || [];
  let left = amount;
  let usdt = 0;
  let xaf = 0;
  for (const l of levels) {
    if (left <= 0) break;
    if (side === 'buy') {
      const q = Math.min(l.quantity, floor2(left / l.price));
      if (q <= 0) break;
      const cost = Math.floor(q * l.price + 1e-7);
      usdt += q;
      xaf += cost;
      left -= cost;
    } else {
      const q = Math.min(l.quantity, left);
      usdt += q;
      xaf += Math.floor(q * l.price + 1e-7);
      left = floor2(left - q);
    }
  }
  return { usdt: floor2(usdt), xaf, avg: usdt > 0 ? Math.round(xaf / usdt) : null, complete: left <= 0.0001 };
};

export const STATUS_LABEL: Record<string, string> = {
  open: 'Ouvert', partial: 'Partiel', filled: 'Exécuté', cancelled: 'Annulé',
  pending: 'En attente', approved: 'Validé', rejected: 'Refusé',
};
