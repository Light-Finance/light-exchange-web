import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import gql from 'graphql-tag';
import { appRootStore } from '../../stores/root.store';
import { Service } from '../../services/service.service';
import { ToastService } from '../../services/toast.service';
import './learn.css';

// Miroir de l'ecran mobile : publier l'app (ou un projet sponsorise) avec son
// code, envoyer le lien ou une capture, validation au dashboard, paiement en
// USDT. Les projets paient une campagne pour que les utilisateurs en parlent.

const CAMPAIGN_FIELDS = `
  id name description link message imageUrl budget fee pool spent remaining
  reward videoReward status note createdAt
`;

const SHARE_STATUS = gql`
  query shareStatus($userId: ID!) {
    shareStatus(userId: $userId) {
      message
      reward
      perMonth
      canSubmit
      approvedThisMonth
      videoReward
      videoPerMonth
      videosThisMonth
      canSubmitVideo
      claims {
        id
        network
        kind
        status
        reward
        note
        createdAt
        campaignName
      }
      campaigns { ${CAMPAIGN_FIELDS} }
      myCampaigns { ${CAMPAIGN_FIELDS} }
      campaignMinBudget
      campaignFeePct
      campaignMinReward
    }
  }
`;
const SHARE_SUBMIT = gql`
  mutation shareSubmit($userId: ID!, $network: String!, $kind: String, $link: String, $imageBase64: String, $campaignId: ID) {
    shareSubmit(userId: $userId, network: $network, kind: $kind, link: $link, imageBase64: $imageBase64, campaignId: $campaignId) {
      id
    }
  }
`;
const CAMPAIGN_CREATE = gql`
  mutation shareCampaignCreate($userId: ID!, $name: String!, $description: String!, $link: String, $message: String, $budget: Float!, $reward: Float!, $imageBase64: String) {
    shareCampaignCreate(userId: $userId, name: $name, description: $description, link: $link, message: $message, budget: $budget, reward: $reward, imageBase64: $imageBase64) {
      id
    }
  }
`;
const CAMPAIGN_STOP = gql`
  mutation shareCampaignStop($userId: ID!, $campaignId: ID!) {
    shareCampaignStop(userId: $userId, campaignId: $campaignId) {
      id
    }
  }
`;

const NETWORKS: [string, string][] = [
  ['whatsapp', 'WhatsApp'],
  ['facebook', 'Facebook'],
  ['tiktok', 'TikTok'],
  ['youtube', 'YouTube'],
  ['instagram', 'Instagram'],
  ['telegram', 'Telegram'],
  ['x', 'X'],
  ['autre', 'Autre'],
];
// Idees de videos : un sujet concret fait une video plus vite qu'une page blanche.
const VIDEO_IDEAS = [
  'Tutoriel : comment déposer avec Mobile Money',
  'Mon premier retrait, de la demande à la réception',
  'Je teste God Bot pendant une semaine',
  "Acheter des actions américaines depuis l'Afrique",
  "Partager Light Exchange : je gagne des USDT",
];
const VIDEO_NETWORKS = ['tiktok', 'youtube', 'facebook', 'instagram', 'autre'];

const STATUS: Record<string, [string, string]> = {
  pending: ['En attente', 'is-wait'],
  approved: ['Validé', 'is-ok'],
  rejected: ['Refusé', 'is-ko'],
  active: ['En ligne', 'is-ok'],
  ended: ['Terminée', ''],
};

interface ICampaign {
  id: string;
  name: string;
  description: string;
  link: string;
  message: string;
  imageUrl: string;
  budget: number;
  fee: number;
  pool: number;
  spent: number;
  remaining: number;
  reward: number;
  videoReward: number;
  status: string;
  note: string;
  createdAt: string;
}

interface IStatus {
  message: string;
  reward: number;
  perMonth: number;
  canSubmit: boolean;
  approvedThisMonth: number;
  videoReward: number;
  videoPerMonth: number;
  videosThisMonth: number;
  canSubmitVideo: boolean;
  claims: { id: string; network: string; kind: string; status: string; reward: number; note: string; createdAt: string; campaignName?: string | null }[];
  campaigns: ICampaign[];
  myCampaigns: ICampaign[];
  campaignMinBudget: number;
  campaignFeePct: number;
  campaignMinReward: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export const ShareEarn = observer(() => {
  const userId = appRootStore.authStore.user?.id;
  const [s, setS] = useState<IStatus | null>(null);
  const [kind, setKind] = useState<'post' | 'video'>('post');
  const [network, setNetwork] = useState('whatsapp');
  const [link, setLink] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Le projet sponsorise en cours de partage (null = Light Exchange).
  const [campaign, setCampaign] = useState<ICampaign | null>(null);
  const [form, setForm] = useState({ name: '', description: '', link: '', message: '', budget: '', reward: '' });
  const setField = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }));

  const load = async (loader = false) => {
    if (!userId) return;
    const r: any = await Service.query({ userId }, SHARE_STATUS, loader);
    if (r?.data?.shareStatus) setS(r.data.shareStatus);
  };
  useEffect(() => {
    load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const text = campaign ? campaign.message : s?.message ?? '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      ToastService.show('Message copié', ToastService.SUCCESS);
    } catch {
      ToastService.show('Copie impossible : sélectionnez le texte', ToastService.ERROR);
    }
  };
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch {
        return;
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };
  const pickImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => setImage(String(reader.result));
    reader.readAsDataURL(file);
  };
  const submit = async () => {
    if (busy || !userId) return;
    if (kind === 'video' && !/^https?:\/\//i.test(link.trim())) {
      ToastService.show('Collez le lien de votre vidéo (YouTube, TikTok…)', ToastService.ERROR);
      return;
    }
    if (!link.trim() && !image) {
      ToastService.show("Ajoutez le lien de votre publication ou une capture d'écran", ToastService.ERROR);
      return;
    }
    setBusy(true);
    const r: any = await Service.mutation({ userId, network, kind, link: link.trim(), imageBase64: kind === 'video' ? null : image, campaignId: campaign?.id ?? null }, SHARE_SUBMIT, true);
    setBusy(false);
    if (r?.data?.shareSubmit) {
      setLink('');
      setImage(null);
      ToastService.show('Envoyé ! La vérification prend entre 15 min et 72 h. Vous serez notifié dès la validation.', ToastService.SUCCESS);
      load(false);
    }
  };

  const pickCampaign = (c: ICampaign | null) => {
    setCampaign(c);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const budget = Number(form.budget) || 0;
  const reward = Number(form.reward) || 0;
  const feePct = s?.campaignFeePct ?? 0.2;
  const pool = round2(budget * (1 - feePct));
  const createCampaign = async () => {
    if (busy || !userId) return;
    const min = s?.campaignMinBudget ?? 20;
    if (form.name.trim().length < 2 || form.description.trim().length < 10) {
      ToastService.show('Donnez le nom et une description de votre projet', ToastService.ERROR);
      return;
    }
    if (budget < min) {
      ToastService.show(`Budget minimum : ${min} USDT`, ToastService.ERROR);
      return;
    }
    if (reward < (s?.campaignMinReward ?? 0.2) || reward > pool) {
      ToastService.show('Récompense par partage invalide', ToastService.ERROR);
      return;
    }
    if (!window.confirm(`Payer ${budget} USDT depuis votre portefeuille pour lancer « ${form.name.trim()} » ?`)) return;
    setBusy(true);
    const r: any = await Service.mutation(
      { userId, name: form.name.trim(), description: form.description.trim(), link: form.link.trim(), message: form.message.trim(), budget, reward },
      CAMPAIGN_CREATE,
      true,
    );
    setBusy(false);
    if (r?.data?.shareCampaignCreate) {
      setForm({ name: '', description: '', link: '', message: '', budget: '', reward: '' });
      ToastService.show('Campagne envoyée ! Elle sera en ligne après vérification (sous 24 h).', ToastService.SUCCESS);
      load(false);
    }
  };
  const stopCampaign = async (c: ICampaign) => {
    if (!userId || !window.confirm(`Arrêter « ${c.name} » ? Le budget non utilisé revient sur votre portefeuille.`)) return;
    const r: any = await Service.mutation({ userId, campaignId: c.id }, CAMPAIGN_STOP, true);
    if (r?.data?.shareCampaignStop) {
      ToastService.show('Campagne arrêtée, budget restant remboursé', ToastService.SUCCESS);
      load(false);
    }
  };

  const video = kind === 'video';
  const networks = video ? NETWORKS.filter(([k]) => VIDEO_NETWORKS.includes(k)) : NETWORKS;
  const blocked = !campaign && s ? (video ? !s.canSubmitVideo : !s.canSubmit) : false;
  const postReward = campaign ? campaign.reward : s?.reward ?? 1;
  const vidReward = campaign ? campaign.videoReward : s?.videoReward ?? 5;

  return (
    <div className="stack">
      <h1 className="screen-title" style={{ marginTop: 0 }}>Partager et gagner</h1>

      <section className="sh-hero">
        <strong>📣 Parlez de Light Exchange</strong>
        <p>
          Publiez l'app sur vos réseaux (statut WhatsApp, Facebook, TikTok…) avec votre code de parrainage.
          Chaque partage validé = +{s?.reward ?? 1} USDT versé directement sur votre portefeuille. Un partage par jour,{' '}
          {s?.perMonth ?? 10} par mois.
        </p>
        <p>
          🎬 Vous faites des vidéos ? Une vidéo YouTube ou TikTok sur l'app rapporte +{s?.videoReward ?? 5} USDT
          ({s?.videoPerMonth ?? 4} par mois).
        </p>
        <b>Ce mois-ci : {s?.approvedThisMonth ?? 0} / {s?.perMonth ?? 10} validés</b>
      </section>

      {s?.campaigns.length ? (
        <>
          <h2 className="sh-h">🚀 Projets qui paient pour être partagés</h2>
          {s.campaigns.map(c => (
            <div key={c.id} className={`sh-camp${campaign?.id === c.id ? ' is-on' : ''}`}>
              <strong>{c.name}</strong>
              <p>{c.description}</p>
              <small>
                +{c.reward} USDT / partage · 🎬 +{c.videoReward} USDT / vidéo · reste {round2(c.remaining)} USDT
              </small>
              <button type="button" className="sh-btn" onClick={() => pickCampaign(c)}>
                {campaign?.id === c.id ? 'Sélectionné ✓' : 'Partager ce projet'}
              </button>
            </div>
          ))}
        </>
      ) : null}

      {campaign ? (
        <div className="sh-camp is-on">
          <span>Vous partagez : <b>{campaign.name}</b></span>
          <button type="button" className="sh-btn sh-btn--ghost" onClick={() => setCampaign(null)}>
            Revenir à Light Exchange
          </button>
        </div>
      ) : null}

      <h2 className="sh-h">1. Publiez</h2>
      <pre className="sh-msg">{text || '…'}</pre>
      <div className="sh-row">
        <button type="button" className="sh-btn" onClick={share}>Partager</button>
        <button type="button" className="sh-btn sh-btn--ghost" onClick={copy}>Copier le texte</button>
      </div>

      <h2 className="sh-h">2. Envoyez la preuve</h2>
      <div className="sh-row">
        <button type="button" className={`sh-chip sh-kind${!video ? ' is-on' : ''}`} onClick={() => { setKind('post'); setNetwork('whatsapp'); }}>
          Statut / publication · +{postReward}
        </button>
        <button type="button" className={`sh-chip sh-kind${video ? ' is-on' : ''}`} onClick={() => { setKind('video'); setNetwork('tiktok'); setImage(null); }}>
          🎬 Vidéo · +{vidReward}
        </button>
      </div>
      {video && !campaign ? (
        <div className="sh-ideas">
          <b>Idées de vidéos ({s?.videosThisMonth ?? 0} / {s?.videoPerMonth ?? 4} ce mois-ci)</b>
          <ul>{VIDEO_IDEAS.map(i => <li key={i}>{i}</li>)}</ul>
          <small>Montrez l'app à l'écran, citez votre code de parrainage, et mettez le lien en description.</small>
        </div>
      ) : null}
      {blocked ? (
        <p className="ln-info">
          {video
            ? 'Maximum de vidéos atteint ce mois-ci. Merci, revenez le mois prochain !'
            : 'Vous avez déjà envoyé votre partage du jour (ou atteint le maximum du mois). Revenez demain !'}
        </p>
      ) : (
        <div className="stack" style={{ gap: 8 }}>
          <div className="sh-chips">
            {networks.map(([k, label]) => (
              <button key={k} type="button" className={`sh-chip${network === k ? ' is-on' : ''}`} onClick={() => setNetwork(k)}>
                {label}
              </button>
            ))}
          </div>
          <input className="sh-input" value={link} onChange={e => setLink(e.target.value)} placeholder={video ? 'Lien de la vidéo (obligatoire)' : 'Lien de la publication (facultatif)'} />
          {video ? null : (
            <label className="sh-btn sh-btn--ghost">
              {image ? 'Changer la capture' : "📷 Ajouter une capture d'écran"}
              <input type="file" accept="image/*" hidden onChange={pickImage} />
            </label>
          )}
          {image && !video ? <img src={image} alt="Capture" className="sh-preview" /> : null}
          <button type="button" className="sh-btn" disabled={busy} onClick={submit}>
            {busy ? 'Envoi…' : 'Envoyer pour validation'}
          </button>
          <small style={{ textAlign: 'center', opacity: 0.7 }}>⏱ La vérification prend entre 15 min et 72 h.</small>
        </div>
      )}

      {s?.claims.length ? <h2 className="sh-h">Mes partages</h2> : null}
      {s?.claims.map(c => {
        const [label, cls] = STATUS[c.status] ?? [c.status, ''];
        return (
          <div key={c.id} className="sh-claim">
            <span>
              <b>{c.kind === 'video' ? '🎬 ' : ''}{NETWORKS.find(([k]) => k === c.network)?.[1] ?? c.network}{c.campaignName ? ` · ${c.campaignName}` : ''}</b> · {new Date(c.createdAt).toLocaleDateString('fr-FR')}
              {c.note ? <small>{c.note}</small> : null}
            </span>
            <b className={cls}>{label}{c.status === 'approved' ? ` +${c.reward}` : ''}</b>
          </div>
        );
      })}

      <h2 className="sh-h">📢 Faites connaître votre projet</h2>
      <section className="sh-hero">
        <p>
          Vous avez un projet, une boutique, une application ? Les utilisateurs de Light Exchange en parlent sur
          leurs réseaux et vous ne payez que les partages vérifiés. Vous fixez le budget et la récompense par
          partage ; {Math.round(feePct * 100)} % du budget couvrent la vérification et la mise en avant. Le budget non utilisé vous
          est remboursé si vous arrêtez la campagne.
        </p>
      </section>
      <div className="stack" style={{ gap: 8 }}>
        <input className="sh-input" value={form.name} onChange={setField('name')} placeholder="Nom du projet" maxLength={80} />
        <textarea className="sh-input" value={form.description} onChange={setField('description')} placeholder="Votre projet en quelques mots" rows={3} maxLength={600} />
        <input className="sh-input" value={form.link} onChange={setField('link')} placeholder="Lien (site, page, app) https://…" />
        <textarea className="sh-input" value={form.message} onChange={setField('message')} placeholder="Texte à partager (facultatif)" rows={3} maxLength={1000} />
        <div className="sh-row">
          <input className="sh-input" type="number" min={s?.campaignMinBudget ?? 20} value={form.budget} onChange={setField('budget')} placeholder={`Budget USDT (min ${s?.campaignMinBudget ?? 20})`} />
          <input className="sh-input" type="number" step="0.1" min={s?.campaignMinReward ?? 0.2} value={form.reward} onChange={setField('reward')} placeholder="USDT par partage" />
        </div>
        {budget > 0 && reward > 0 ? (
          <small style={{ opacity: 0.8 }}>
            {pool} USDT pour les partageurs ≈ {Math.floor(pool / reward)} partages (une vidéo compte 5 partages).
          </small>
        ) : null}
        <button type="button" className="sh-btn" disabled={busy} onClick={createCampaign}>
          {busy ? 'Envoi…' : `Payer ${budget || '…'} USDT et lancer la campagne`}
        </button>
      </div>

      {s?.myCampaigns.length ? <h2 className="sh-h">Mes campagnes</h2> : null}
      {s?.myCampaigns.map(c => {
        const [label, cls] = STATUS[c.status] ?? [c.status, ''];
        return (
          <div key={c.id} className="sh-claim">
            <span>
              <b>{c.name}</b> · {round2(c.spent)} / {c.pool} USDT versés
              {c.note ? <small>{c.note}</small> : null}
            </span>
            <span>
              <b className={cls}>{label}</b>
              {c.status === 'active' || c.status === 'pending' ? (
                <button type="button" className="sh-chip" onClick={() => stopCampaign(c)}>Arrêter</button>
              ) : null}
            </span>
          </div>
        );
      })}
    </div>
  );
});
