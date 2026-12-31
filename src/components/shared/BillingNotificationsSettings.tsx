import React, { useState } from 'react';
import {
  Bell,
  CheckCircle2,
  CreditCard,
  ShieldCheck,
} from 'lucide-react';
import { useLMS } from '../../context/LMSContext';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ForbiddenState,
  InlineAlert,
  ProgressBar,
  SectionHeader,
  Tabs,
} from '../ui/Primitives';

export const BillingPage: React.FC = () => {
  const { pushToast } = useLMS();
  const [coupon, setCoupon] = useState('');
  const [discountApplied, setDiscountApplied] = useState(false);

  const plans = [
    { name: 'Standard School', price: '₹499 / student / yr', features: ['TN State OR CBSE', 'Core LMS & Exams', 'Standard Analytics'], current: false },
    { name: 'Institutional Pro', price: '₹799 / student / yr', features: ['All 4 Boards (9–12)', 'Contextual AI Tutor', 'AI Video Studio', 'Audit & Overrides'], current: true },
    { name: 'Enterprise District', price: 'Custom', features: ['Multi-Campus Governance', 'Dedicated SLA & Support', 'Custom Integrations'], current: false },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader title="Subscription, Plans & Billing" subtitle="Manage plans, usage limits, invoices, coupons & refund requests" />

      <div className="grid md:grid-cols-3 gap-4">
        {plans.map((p) => (
          <Card key={p.name} className={`p-5 flex flex-col justify-between gap-4 ${p.current ? 'border-blue-700 ring-1 ring-blue-700' : ''}`}>
            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">{p.name}</h2>
                {p.current && <Badge tone="blue">Active Plan</Badge>}
              </div>
              <p className="text-xl font-semibold tabular-nums text-slate-900 mt-2">{p.price}</p>
              <ul className="mt-3 space-y-1.5 text-xs text-slate-600 list-disc pl-4">
                {p.features.map((f) => <li key={f}>{f}</li>)}
              </ul>
            </div>
            <Button variant={p.current ? 'outline' : 'primary'} size="sm" onClick={() => pushToast(p.current ? 'Managing active plan' : `Checkout initiated for ${p.name}`, 'info')}>
              {p.current ? 'Current Plan' : 'Upgrade / Switch'}
            </Button>
          </Card>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Subscription Usage Limits</h3>
          <ProgressBar value={62} color="blue" label="Enrolled Seats (1,240 / 2,000)" showLabel />
          <ProgressBar value={37} color="green" label="Cloud Storage (1.84 TB / 5.0 TB)" showLabel />
          <ProgressBar value={71} color="amber" label="Monthly AI Video Renders (142 / 200)" showLabel />
          <div className="pt-2 flex gap-2">
            <input value={coupon} onChange={(e) => setCoupon(e.target.value)} placeholder="Apply coupon (e.g., TNEDU10)" className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg" />
            <Button size="sm" variant="outline" onClick={() => { setDiscountApplied(true); pushToast('Coupon applied: 10% institutional discount', 'success'); }}>Apply</Button>
          </div>
          {discountApplied && <p className="text-xs text-emerald-700 font-medium">10% institutional discount applied to next renewal.</p>}
        </Card>

        <Card className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Billing History &amp; Invoices</h3>
          {[
            { id: 'INV-2026-104', date: '2026-07-01', amount: '₹9,90,760', status: 'Paid' },
            { id: 'INV-2025-088', date: '2025-07-01', amount: '₹8,54,000', status: 'Paid' },
          ].map((inv) => (
            <div key={inv.id} className="p-3 rounded-lg border border-slate-200 flex items-center justify-between text-xs">
              <div>
                <p className="font-semibold text-slate-900 flex items-center gap-1.5"><CreditCard className="h-3.5 w-3.5 text-slate-500" /> {inv.id}</p>
                <p className="text-slate-500">{inv.date} · {inv.amount}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="green">{inv.status}</Badge>
                <Button size="sm" variant="ghost" onClick={() => pushToast(`Receipt ${inv.id} downloaded`, 'info')}>PDF</Button>
              </div>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
};

export const NotificationsPage: React.FC = () => {
  const { notifications, markNotificationRead, markAllNotificationsRead, pushToast } = useLMS();
  const [quietHours, setQuietHours] = useState(true);
  const [channels, setChannels] = useState({ inApp: true, email: true, sms: false, whatsapp: true });

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Notifications & Preferences"
        subtitle="Classes, deadlines, exam reminders, results, chapter unlocks, overrides & attendance alerts"
        actions={
          <Button size="sm" variant="outline" onClick={markAllNotificationsRead}>Mark All Read</Button>
        }
      />

      <div className="grid lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-2.5">
          {notifications.map((n) => (
            <Card
              key={n.id}
              onClick={() => markNotificationRead(n.id)}
              className={`p-4 flex items-start justify-between gap-3 ${!n.read ? 'border-blue-300 bg-blue-50/30' : ''}`}
            >
              <div className="flex items-start gap-2.5">
                <Bell className={`h-4 w-4 mt-0.5 shrink-0 ${!n.read ? 'text-blue-700' : 'text-slate-400'}`} />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={n.severity === 'success' ? 'green' : n.severity === 'warning' ? 'amber' : n.severity === 'error' ? 'red' : 'blue'}>{n.category}</Badge>
                    {!n.read && <span className="h-2 w-2 rounded-full bg-blue-700" />}
                  </div>
                  <p className="text-sm font-semibold text-slate-900 mt-1">{n.title}</p>
                  <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                </div>
              </div>
              <span className="text-[11px] text-slate-400 whitespace-nowrap">{n.timestamp}</span>
            </Card>
          ))}
        </div>

        <Card className="p-5 h-fit space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">Delivery Channels</h3>
          <div className="space-y-2 text-xs">
            {([
              ['inApp', 'In-App Alerts'],
              ['email', 'Email Digest'],
              ['sms', 'SMS (Urgent Exam Alerts)'],
              ['whatsapp', 'Parent WhatsApp Summaries'],
            ] as const).map(([k, lbl]) => (
              <label key={k} className="flex items-center justify-between p-2 rounded bg-slate-50 border border-slate-100 cursor-pointer">
                <span>{lbl}</span>
                <input type="checkbox" checked={channels[k]} onChange={() => setChannels((p) => ({ ...p, [k]: !p[k] }))} />
              </label>
            ))}
          </div>
          <div className="pt-3 border-t border-slate-100 space-y-2 text-xs">
            <label className="flex items-center justify-between font-medium cursor-pointer">
              <span>Quiet Hours (10:00 PM – 6:30 AM)</span>
              <input type="checkbox" checked={quietHours} onChange={() => setQuietHours(!quietHours)} />
            </label>
            <Button size="sm" className="w-full" onClick={() => pushToast('Notification preferences saved', 'success')}>Save Preferences</Button>
          </div>
        </Card>
      </div>
    </div>
  );
};

export const SettingsPage: React.FC = () => {
  const {
    user,
    role,
    language,
    setLanguage,
    lowBandwidth,
    setLowBandwidth,
    reducedMotion,
    setReducedMotion,
    offlineMode,
    setOfflineMode,
    pushToast,
  } = useLMS();
  const [tab, setTab] = useState('account');

  return (
    <div className="space-y-5">
      <SectionHeader title="Account, Security & Accessibility Settings" subtitle={`${user.name} · ${user.email}`} />
      <Tabs
        tabs={[
          { id: 'account', label: 'Account & Security' },
          { id: 'accessibility', label: 'Language & Accessibility' },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === 'account' && (
        <Card className="p-5 max-w-2xl space-y-4">
          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
              <input defaultValue={user.name} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
              <input defaultValue={user.email} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0" /> Two-Factor Authentication (SMS/Email OTP) is enabled for your account.
          </div>
          <Button size="sm" onClick={() => pushToast('Security settings updated', 'success')}>Save Account Changes</Button>
        </Card>
      )}

      {tab === 'accessibility' && (
        <Card className="p-5 max-w-2xl space-y-3 text-sm">
          <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div>
              <p className="font-medium text-slate-900">Interface Language</p>
              <p className="text-xs text-slate-500">Switch core navigation &amp; lesson headers between English and Tamil</p>
            </div>
            <div className="flex gap-1.5">
              <Button size="sm" variant={language === 'en' ? 'primary' : 'outline'} onClick={() => setLanguage('en')}>English</Button>
              <Button size="sm" variant={language === 'ta' ? 'primary' : 'outline'} onClick={() => setLanguage('ta')}>தமிழ்</Button>
            </div>
          </div>
          <label className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
            <div>
              <p className="font-medium text-slate-900">Low-Bandwidth Learning Mode</p>
              <p className="text-xs text-slate-500">Prioritize audio streams, text transcripts, and lightweight rendering</p>
            </div>
            <input type="checkbox" checked={lowBandwidth} onChange={(e) => setLowBandwidth(e.target.checked)} />
          </label>
          <label className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
            <div>
              <p className="font-medium text-slate-900">Reduced Motion</p>
              <p className="text-xs text-slate-500">Minimize transitions and animations for accessibility</p>
            </div>
            <input type="checkbox" checked={reducedMotion} onChange={(e) => setReducedMotion(e.target.checked)} />
          </label>
          <label className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
            <div>
              <p className="font-medium text-slate-900">Offline Learning Mode</p>
              <p className="text-xs text-slate-500">Access downloaded notes and saved drafts while offline</p>
            </div>
            <input type="checkbox" checked={offlineMode} onChange={(e) => setOfflineMode(e.target.checked)} />
          </label>
        </Card>
      )}
    </div>
  );
};
