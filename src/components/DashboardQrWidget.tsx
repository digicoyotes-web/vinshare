import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Lock,
  MapPin,
  QrCode,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { ProjectRecord } from '../types/erp';
import { requestSignedSitePortalToken } from '../services/authApi';

interface DashboardQrWidgetProps {
  projects: ProjectRecord[];
  onOpenSitePortal: (projectId: string) => void;
}

export const DashboardQrWidget: React.FC<DashboardQrWidgetProps> = ({
  projects,
  onOpenSitePortal,
}) => {
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id || '');
  const [signedTokens, setSignedTokens] = useState<Record<string, string>>({});
  const [tokenLoading, setTokenLoading] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || projects[0],
    [projects, selectedProjectId]
  );

  useEffect(() => {
    if (!selectedProject) return;
    if (signedTokens[selectedProject.id]) return;

    let cancelled = false;
    setTokenLoading(true);
    requestSignedSitePortalToken({
      projectId: selectedProject.id,
      projectCode: selectedProject.code,
    })
      .then((res) => {
        if (!cancelled) {
          setSignedTokens((prev) => ({ ...prev, [selectedProject.id]: res.token }));
        }
      })
      .catch(() => {
        // Token requires active authenticated session; leave empty if unavailable
      })
      .finally(() => {
        if (!cancelled) setTokenLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedProject, signedTokens]);

  const portalUrl = useMemo(() => {
    if (!selectedProject) return '';
    const token = signedTokens[selectedProject.id];
    if (!token) return '';
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://vinshar-erp.app';
    return `${origin}/?portal=site&token=${encodeURIComponent(token)}`;
  }, [selectedProject, signedTokens]);

  useEffect(() => {
    let cancelled = false;
    if (!portalUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(portalUrl, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#14263D',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [portalUrl]);

  if (!selectedProject) return null;

  const completedChecks = selectedProject.checklist.filter((c) => c.completed).length;
  const totalChecks = selectedProject.checklist.length;

  const handleCopyLink = async () => {
    if (!portalUrl) return;
    try {
      await navigator.clipboard.writeText(portalUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API fallback omitted for iframe compatibility
    }
  };

  const handleDownloadQrPng = () => {
    if (!qrDataUrl) return;
    const anchor = document.createElement('a');
    anchor.href = qrDataUrl;
    anchor.download = `${selectedProject.code}-Field-Portal-QR.png`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  return (
    <div className="h-full rounded-2xl border border-[#ECEEF2] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 h-full">
        {/* Left: Site Selector & Field Portal Context */}
        <div className="flex-1 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#6366F1] shrink-0">
                <QrCode className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-[15px] font-semibold text-[#111827]">
                  Site Quick-Access Field Portal QR
                </h2>
                <p className="text-xs text-[#6B7280]">
                  Signed per-site QR link for authenticated supervisors.
                </p>
              </div>
            </div>

            <div className="w-full sm:w-auto">
              <select
                value={selectedProject.id}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                aria-label="Select site for Field Portal QR code"
                className="w-full sm:w-64 rounded-xl border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#111827] focus:border-[#6366F1] focus:outline-none"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.clientName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-[#F0F1F5] bg-[#F9FAFB] p-3.5 text-xs">
            <div className="flex items-start gap-2 min-w-0">
              <MapPin className="h-4 w-4 text-[#6366F1] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[11px] text-[#6B7280]">Assigned Site</div>
                <div className="font-semibold text-[#111827] truncate" title={selectedProject.siteName}>
                  {selectedProject.siteName}
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2 min-w-0">
              <Users className="h-4 w-4 text-[#15803D] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[11px] text-[#6B7280]">Ops Manager &amp; Strength</div>
                <div className="font-semibold text-[#111827] truncate tabular-nums">
                  {selectedProject.opsManager} · {selectedProject.approvedManpower} Staff
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2 min-w-0">
              <ShieldCheck className="h-4 w-4 text-[#4F46E5] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[11px] text-[#6B7280]">Mobilization Status</div>
                <div className="font-semibold text-[#111827] truncate tabular-nums">
                  {selectedProject.closingStatus} ({completedChecks}/{totalChecks})
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex-1 min-w-[180px] flex items-center gap-2 rounded-xl border border-[#E6E8EE] bg-[#F9FAFB] px-3 py-1.5 font-mono text-[11px] text-[#4B5563]">
              <Lock className="h-3.5 w-3.5 text-[#15803D] shrink-0" />
              <span className="truncate">
                {portalUrl || (tokenLoading ? 'Generating signed site token...' : 'Sign in to issue signed portal link')}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyLink}
                disabled={!portalUrl}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#374151] hover:bg-[#F9FAFB] transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#15803D]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadQrPng}
                disabled={!qrDataUrl}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#374151] hover:bg-[#F9FAFB] transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                QR PNG
              </button>
              <button
                type="button"
                onClick={() => onOpenSitePortal(selectedProject.id)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#111827] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1F2937] transition-colors whitespace-nowrap"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Portal
              </button>
            </div>
          </div>
        </div>

        {/* Right: Scannable QR Badge */}
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#F0F1F5] bg-[#F9FAFB] p-3.5 shrink-0 self-center lg:self-stretch">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`Signed QR Code for ${selectedProject.code} site portal`}
              width={120}
              height={120}
              className="h-28 w-28 rounded-xl bg-white p-1.5 border border-[#ECEEF2]"
            />
          ) : (
            <div className="h-28 w-28 rounded-xl bg-white border border-[#ECEEF2] flex items-center justify-center text-xs text-[#9CA3AF]">
              {tokenLoading ? 'Signing...' : 'Generating...'}
            </div>
          )}
          <div className="mt-2 text-[11px] font-mono font-semibold text-[#111827] tabular-nums">
            {selectedProject.code}
          </div>
          <div className="text-[10px] text-[#6B7280]">Signed · Login Required</div>
        </div>
      </div>
    </div>
  );
};
