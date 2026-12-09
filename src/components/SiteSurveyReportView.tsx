import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileJson,
  Mail,
  Printer,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  ASSESSMENT_DEPTS,
  buildFacilitySvgPlaceholder,
  buildSampleSiteSurveyState,
  CLUB_MANPOWER,
  CLUB_PARAMETERS,
  EQUIPMENT_LIST,
  EVIDENCE_SLOTS,
  GARDEN_MANPOWER,
  GARDEN_PARAMETERS,
  GENERAL_INFO_FIELDS,
  getDefaultSurveyFields,
  getScoreRating,
  getStatusToneClass,
  HK_MANPOWER,
  HK_PARAMETERS,
  INSPECTION_STATUS_OPTIONS,
  MEP_CONDITION_OPTIONS,
  MEP_SYSTEMS,
  OBSERVATION_DEPTS,
  PRIORITY_OPTIONS,
  SAFETY_AVAIL_OPTIONS,
  SAFETY_PARAMS,
  SECTION_BANNERS,
  SITE_SURVEY_STORAGE_KEY,
  SURVEY_NAV_SECTIONS,
  TECH_DOC_OPTIONS,
  TECH_DOCS,
  TECH_MANPOWER,
  type SiteSurveyBannerSlot,
  type SiteSurveyState,
} from '../data/siteSurveyConfig';
import { buildGmailComposeUrl } from '../services/smtpApi';
import type { ClientRecord } from '../types/erp';
import { buildPdfBlob, downloadDocumentPdf, type PdfDocumentSpec } from '../utils/pdfGenerator';
import type { EmailComposeContext } from './EmailComposeModal';

interface SiteSurveyReportViewProps {
  clients: ClientRecord[];
  onOpenEmailCompose?: (ctx: EmailComposeContext) => void;
}

function loadInitialSurveyState(): SiteSurveyState {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(SITE_SURVEY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SiteSurveyState>;
        if (parsed && typeof parsed === 'object') {
          return {
            fields: { ...getDefaultSurveyFields(), ...(parsed.fields || {}) },
            customImages: parsed.customImages || {},
          };
        }
      }
    }
  } catch {
    // Fallback to clean defaults on corrupt storage
  }
  return {
    fields: getDefaultSurveyFields(),
    customImages: {},
  };
}

function parseNum(value: string | undefined): number {
  if (!value) return 0;
  const n = parseFloat(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function formatVarianceLabel(diff: number): { text: string; cls: string } {
  if (diff < 0) return { text: `${diff} (Shortfall)`, cls: 'text-rose-700 font-semibold' };
  if (diff > 0) return { text: `+${diff} (Surplus)`, cls: 'text-emerald-700 font-semibold' };
  return { text: '0', cls: 'text-slate-500' };
}

export const SiteSurveyReportView: React.FC<SiteSurveyReportViewProps> = ({
  clients,
  onOpenEmailCompose,
}) => {
  const [survey, setSurvey] = useState<SiteSurveyState>(loadInitialSurveyState);
  const [activeSectionId, setActiveSectionId] = useState<string>('sec-1');
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [saveLabel, setSaveLabel] = useState<string>('Auto-saved locally');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  // Persist automatically on every state change
  useEffect(() => {
    try {
      localStorage.setItem(SITE_SURVEY_STORAGE_KEY, JSON.stringify(survey));
      setSaveLabel(
        `Saved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      );
    } catch {
      setSaveLabel('Local storage limit reached');
    }
  }, [survey]);

  // Clear inline notice after 4.5s
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Scroll spy for section navigation
  useEffect(() => {
    const handleScroll = () => {
      const y = window.scrollY + 170;
      let current = SURVEY_NAV_SECTIONS[0].id as string;
      for (const sec of SURVEY_NAV_SECTIONS) {
        const el = document.getElementById(sec.id);
        if (el && el.offsetTop <= y) {
          current = sec.id;
        }
      }
      setActiveSectionId(current);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const getField = (key: string): string => survey.fields[key] ?? '';

  const setField = (key: string, value: string) => {
    setSurvey((prev) => ({
      ...prev,
      fields: {
        ...prev.fields,
        [key]: value,
      },
    }));
  };

  const handleUploadImage = (storageKey: string, file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSurvey((prev) => ({
          ...prev,
          customImages: {
            ...prev.customImages,
            [storageKey]: reader.result as string,
          },
        }));
        setNotice({ type: 'success', text: `Uploaded photo "${file.name}".` });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleResetImage = (storageKey: string) => {
    setSurvey((prev) => {
      const nextImages = { ...prev.customImages };
      delete nextImages[storageKey];
      return { ...prev, customImages: nextImages };
    });
  };

  const handleLinkErpClient = (clientId: string) => {
    setSelectedClientId(clientId);
    const client = clients.find((c) => c.id === clientId);
    if (!client) return;
    const today = new Date().toISOString().split('T')[0];
    setSurvey((prev) => ({
      ...prev,
      fields: {
        ...prev.fields,
        'meta.clientProject': client.companyName,
        'meta.surveyDate': prev.fields['meta.surveyDate'] || today,
        'general.f0': client.companyName,
        'general.f1': client.siteAddress || client.billingAddress,
        'general.f9': `${client.contactPerson}${client.designation ? ` (${client.designation})` : ''}`,
        'general.f11': prev.fields['general.f11'] || today,
        'sig.clientName': client.contactPerson,
        'sig.clientDesig': client.designation || 'Client Representative',
      },
    }));
    setNotice({
      type: 'success',
      text: `Synced site metadata from ERP client "${client.companyName}".`,
    });
  };

  const handleLoadSample = () => {
    setSurvey(buildSampleSiteSurveyState());
    setSelectedClientId('');
    setConfirmResetOpen(false);
    setNotice({
      type: 'success',
      text: 'Loaded sample Site Survey Report (Hiranandani Meadows CHS Ltd.).',
    });
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(survey, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const ref = (getField('meta.refNo') || 'vinshar-site-survey').replace(/[^a-z0-9-_]/gi, '_');
    a.href = url;
    a.download = `${ref}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice({ type: 'success', text: `Exported survey JSON (${ref}.json).` });
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}')) as Partial<SiteSurveyState>;
        if (!parsed || typeof parsed !== 'object' || !parsed.fields) {
          throw new Error('Invalid format');
        }
        setSurvey({
          fields: { ...getDefaultSurveyFields(), ...parsed.fields },
          customImages: parsed.customImages || {},
        });
        setNotice({ type: 'success', text: `Imported survey data from "${file.name}".` });
      } catch {
        setNotice({
          type: 'error',
          text: 'Could not import JSON. Please select a valid Site Survey Report export file.',
        });
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmReset = () => {
    localStorage.removeItem(SITE_SURVEY_STORAGE_KEY);
    setSurvey({ fields: getDefaultSurveyFields(), customImages: {} });
    setSelectedClientId('');
    setConfirmResetOpen(false);
    setNotice({ type: 'success', text: 'Site Survey Report has been reset.' });
  };

  // Live Manpower Calculations across Sections 2 - 5
  const manpowerSummary = useMemo(() => {
    const sumGroup = (prefix: string, count: number) => {
      let existing = 0;
      let required = 0;
      for (let i = 0; i < count; i++) {
        existing += parseNum(survey.fields[`mp.${prefix}.ex.${i}`]);
        required += parseNum(survey.fields[`mp.${prefix}.req.${i}`]);
      }
      return { existing, required, gap: existing - required };
    };

    const hk = sumGroup('hk', HK_MANPOWER.length);
    const tech = sumGroup('tech', TECH_MANPOWER.length);
    const club = sumGroup('club', CLUB_MANPOWER.length);
    const garden = sumGroup('garden', GARDEN_MANPOWER.length);
    const grandExisting = hk.existing + tech.existing + club.existing + garden.existing;
    const grandRequired = hk.required + tech.required + club.required + garden.required;

    return {
      hk,
      tech,
      club,
      garden,
      grand: {
        existing: grandExisting,
        required: grandRequired,
        gap: grandExisting - grandRequired,
      },
    };
  }, [survey.fields]);

  // Safety compliance %
  const safetyMetrics = useMemo(() => {
    let yes = 0;
    let applicable = 0;
    SAFETY_PARAMS.forEach((_, idx) => {
      const val = survey.fields[`safety.avail.${idx}`] || '';
      if (val && val !== 'N/A') {
        applicable += 1;
        if (val === 'Yes') yes += 1;
      }
    });
    const pct = applicable > 0 ? Math.round((yes / applicable) * 100) : 0;
    return { yes, applicable, pct };
  }, [survey.fields]);

  // Department & Overall Site Score
  const scoreSummary = useMemo(() => {
    let sum = 0;
    let count = 0;
    const byDept: Record<string, number | null> = {};

    ASSESSMENT_DEPTS.forEach((d) => {
      const raw = survey.fields[`score.${d.key}`];
      if (raw !== undefined && raw !== '') {
        const clamped = Math.min(100, Math.max(0, parseFloat(raw) || 0));
        byDept[d.key] = clamped;
        sum += clamped;
        count += 1;
      } else {
        byDept[d.key] = null;
      }
    });

    const overall = count > 0 ? Math.round((sum / count) * 10) / 10 : 0;
    return {
      byDept,
      count,
      overall,
      rating: count > 0 ? getScoreRating(overall) : null,
    };
  }, [survey.fields]);

  const linkedClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId),
    [clients, selectedClientId]
  );

  const reportTitle =
    getField('meta.clientProject').trim() ||
    getField('general.f0').trim() ||
    'Facility Site Survey';
  const reportRef = getField('meta.refNo').trim() || 'VIS/SSR/DRAFT';
  const surveyDate = getField('meta.surveyDate') || new Date().toISOString().split('T')[0];

  const buildSurveyPdfSpec = (): PdfDocumentSpec => {
    const safeFilename = `${reportRef.replace(/[^a-z0-9-_]/gi, '_')}_Site_Survey_Report.pdf`;
    return {
      filename: safeFilename,
      headerBanner: 'VINSHAR INTEGRATED SERVICES PVT. LTD. · SITE SURVEY REPORT',
      title: reportTitle,
      subtitle: `Ref: ${reportRef} · ${getField('meta.location') || 'Thane, Maharashtra'} · Date: ${surveyDate}`,
      metaPairs: [
        ['Prepared By', getField('meta.preparedBy') || 'Vinshar Integrated Services Pvt. Ltd.'],
        ['Site Address', getField('general.f1') || getField('meta.location') || '-'],
        ['Total Area', getField('general.f2') || '-'],
        ['Towers / Units', `${getField('general.f3') || '-'} / ${getField('general.f5') || '-'}`],
        ['Site Representative', getField('general.f9') || '-'],
        ['Safety Compliance', `${safetyMetrics.pct}% (${safetyMetrics.yes}/${safetyMetrics.applicable} Yes)`],
      ],
      tableTitle: 'Overall Manpower & Departmental Assessment Summary',
      tableHeaders: ['Department', 'Existing', 'Required', 'Variance / Score'],
      tableRows: [
        [
          'Housekeeping',
          String(manpowerSummary.hk.existing),
          String(manpowerSummary.hk.required),
          `${manpowerSummary.hk.gap} | Score: ${scoreSummary.byDept.hk ?? '-'}/100`,
        ],
        [
          'Technical Services (MEP)',
          String(manpowerSummary.tech.existing),
          String(manpowerSummary.tech.required),
          `${manpowerSummary.tech.gap} | Score: ${scoreSummary.byDept.tech ?? '-'}/100`,
        ],
        [
          'Club House Services',
          String(manpowerSummary.club.existing),
          String(manpowerSummary.club.required),
          `${manpowerSummary.club.gap} | Score: ${scoreSummary.byDept.club ?? '-'}/100`,
        ],
        [
          'Garden & Landscaping',
          String(manpowerSummary.garden.existing),
          String(manpowerSummary.garden.required),
          `${manpowerSummary.garden.gap} | Score: ${scoreSummary.byDept.garden ?? '-'}/100`,
        ],
        [
          'Safety & Compliance',
          `${safetyMetrics.yes} Yes`,
          `${safetyMetrics.applicable} Checked`,
          `${safetyMetrics.pct}% | Score: ${scoreSummary.byDept.safety ?? '-'}/100`,
        ],
      ],
      summaryRows: [
        ['Total Existing Manpower', String(manpowerSummary.grand.existing)],
        ['Total Required Manpower', String(manpowerSummary.grand.required)],
        ['Net Staffing Variance', formatVarianceLabel(manpowerSummary.grand.gap).text],
        [
          'Overall Site Assessment Score',
          `${scoreSummary.overall} / 100 (${scoreSummary.rating?.label || 'Pending Scoring'})`,
        ],
      ],
      footerNote: `Prepared: ${getField('sig.preparedName') || '-'} · Verified: ${getField('sig.verifiedName') || '-'} · Client Rep: ${getField('sig.clientName') || '-'}`,
    };
  };

  const handleDownloadPdf = () => {
    downloadDocumentPdf(buildSurveyPdfSpec());
  };

  const surveyEmailDraft = useMemo(() => {
    const subject = `Site Survey Report ${reportRef} — ${reportTitle}`;
    const body = [
      `SITE SURVEY REPORT (${reportRef})`,
      `Client / Project: ${reportTitle}`,
      `Location: ${getField('general.f1') || getField('meta.location') || 'Thane, Maharashtra'}`,
      `Survey Date: ${surveyDate}`,
      '',
      'Executive Summary:',
      `- Existing Manpower: ${manpowerSummary.grand.existing} | Required: ${manpowerSummary.grand.required} (${formatVarianceLabel(manpowerSummary.grand.gap).text})`,
      `- Safety Compliance: ${safetyMetrics.pct}% (${safetyMetrics.yes}/${safetyMetrics.applicable} parameters verified Yes)`,
      `- Overall Site Score: ${scoreSummary.overall} / 100 (${scoreSummary.rating?.label || 'Pending Scoring'})`,
      '',
      'Department Breakdown:',
      `- Housekeeping: ${manpowerSummary.hk.existing}/${manpowerSummary.hk.required} staff | Score: ${scoreSummary.byDept.hk ?? '--'}/100`,
      `- Technical (MEP): ${manpowerSummary.tech.existing}/${manpowerSummary.tech.required} staff | Score: ${scoreSummary.byDept.tech ?? '--'}/100`,
      `- Club House: ${manpowerSummary.club.existing}/${manpowerSummary.club.required} staff | Score: ${scoreSummary.byDept.club ?? '--'}/100`,
      `- Garden Services: ${manpowerSummary.garden.existing}/${manpowerSummary.garden.required} staff | Score: ${scoreSummary.byDept.garden ?? '--'}/100`,
      getField('remarks.overall') ? `\nOverall Remarks:\n${getField('remarks.overall')}` : '',
      '\nRegards,\nVinshar Integrated Services Pvt. Ltd.',
    ]
      .filter((line) => line !== undefined)
      .join('\n');

    return {
      to: linkedClient?.email || '',
      subject,
      body,
    };
  }, [
    reportRef,
    reportTitle,
    surveyDate,
    manpowerSummary,
    safetyMetrics,
    scoreSummary,
    linkedClient,
    survey.fields,
  ]);

  const handleOpenEmailModal = () => {
    if (!onOpenEmailCompose) return;
    const pdfSpec = buildSurveyPdfSpec();
    onOpenEmailCompose({
      projectId: linkedClient?.id || reportRef,
      projectCode: reportRef,
      entityType: 'project',
      entityId: reportRef,
      entityReference: reportRef,
      clientId: linkedClient?.id || '',
      clientName: reportTitle,
      toEmail: surveyEmailDraft.to,
      subject: surveyEmailDraft.subject,
      body: surveyEmailDraft.body,
      attachmentName: pdfSpec.filename,
      templateVariables: {
        clientName: reportTitle,
        reference: reportRef,
        siteName: getField('general.f1') || getField('meta.location'),
        amount: `${scoreSummary.overall} / 100`,
      },
      onDownloadPdf: handleDownloadPdf,
      buildAttachmentBlob: () => buildPdfBlob(pdfSpec),
    });
  };

  const scrollToSection = (sectionId: string) => {
    setActiveSectionId(sectionId);
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const renderBannerStrip = (banners: SiteSurveyBannerSlot[]) => (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
      {banners.map((b) => {
        const imgSrc =
          survey.customImages[b.id] ||
          buildFacilitySvgPlaceholder(b.title, b.subtitle, b.accent, b.visualKey);
        return (
          <div
            key={b.id}
            className="group relative overflow-hidden rounded-xl border border-slate-200 bg-[#14263D] aspect-[16/10]"
          >
            <img
              src={imgSrc}
              alt={b.title}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-transparent px-3 pb-2.5 pt-8 text-white">
              <span className="text-xs font-semibold leading-snug">{b.title}</span>
              <label className="no-print shrink-0 cursor-pointer rounded-md border border-white/30 bg-white/15 px-2 py-1 text-[11px] font-medium text-white backdrop-blur-xs hover:bg-white/25 whitespace-nowrap">
                Replace
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    handleUploadImage(b.id, e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>
        );
      })}
    </div>
  );

  const renderManpowerTable = (
    prefix: 'hk' | 'tech' | 'club' | 'garden',
    roles: readonly string[],
    totals: { existing: number; required: number; gap: number }
  ) => {
    const totalVar = formatVarianceLabel(totals.gap);
    return (
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-[#14263D] text-white text-left">
              <th className="px-3.5 py-2.5 font-semibold">Designation</th>
              <th className="px-3.5 py-2.5 font-semibold text-center w-32">Existing</th>
              <th className="px-3.5 py-2.5 font-semibold text-center w-32">Required</th>
              <th className="px-3.5 py-2.5 font-semibold text-center w-36">Variance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {roles.map((role, idx) => {
              const exKey = `mp.${prefix}.ex.${idx}`;
              const reqKey = `mp.${prefix}.req.${idx}`;
              const diff = parseNum(getField(exKey)) - parseNum(getField(reqKey));
              const v = formatVarianceLabel(diff);
              return (
                <tr key={role} className="hover:bg-slate-50/80">
                  <td className="px-3.5 py-2 font-medium text-[#14263D]">{role}</td>
                  <td className="px-3.5 py-2">
                    <input
                      type="number"
                      min={0}
                      value={getField(exKey)}
                      onChange={(e) => setField(exKey, e.target.value)}
                      placeholder="0"
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-center font-mono tabular-nums text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                    />
                  </td>
                  <td className="px-3.5 py-2">
                    <input
                      type="number"
                      min={0}
                      value={getField(reqKey)}
                      onChange={(e) => setField(reqKey, e.target.value)}
                      placeholder="0"
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-center font-mono tabular-nums text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                    />
                  </td>
                  <td className={`px-3.5 py-2 text-center font-mono tabular-nums ${v.cls}`}>
                    {v.text}
                  </td>
                </tr>
              );
            })}
            <tr className="bg-slate-100/90 font-bold text-[#14263D] border-t-2 border-slate-200">
              <td className="px-3.5 py-2.5">Total</td>
              <td className="px-3.5 py-2.5 text-center font-mono tabular-nums">{totals.existing}</td>
              <td className="px-3.5 py-2.5 text-center font-mono tabular-nums">{totals.required}</td>
              <td className={`px-3.5 py-2.5 text-center font-mono tabular-nums ${totalVar.cls}`}>
                {totalVar.text}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Executive Action Toolbar */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>Pre-Sales &amp; Technical Audit</span>
              <span aria-hidden="true">·</span>
              <span>{saveLabel}</span>
            </div>
            <h1 className="text-lg font-bold text-[#14263D] mt-0.5 flex items-center gap-2">
              <ClipboardCheck className="h-5 w-5 text-[#8E0D0D] shrink-0" />
              <span>Site Survey Report</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Link ERP Client */}
            <div className="flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5 text-slate-500 shrink-0" />
              <select
                value={selectedClientId}
                onChange={(e) => handleLinkErpClient(e.target.value)}
                aria-label="Prefill from ERP Client"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-[#14263D] focus:border-[#2463EB] focus:outline-none max-w-[190px]"
              >
                <option value="">Prefill from ERP Client...</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Fill Sample Data
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#14263D] hover:bg-slate-50 whitespace-nowrap"
            >
              <FileJson className="h-3.5 w-3.5 text-slate-600" />
              Export JSON
            </button>

            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#14263D] hover:bg-slate-50 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5 text-slate-600" />
              Import JSON
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={handleImportJson}
            />

            <a
              href={buildGmailComposeUrl(surveyEmailDraft)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 whitespace-nowrap"
            >
              <Mail className="h-3.5 w-3.5 text-rose-700" />
              Open in Gmail
            </a>

            {onOpenEmailCompose && (
              <button
                type="button"
                onClick={handleOpenEmailModal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#14263D] hover:bg-slate-50 whitespace-nowrap"
              >
                <Mail className="h-3.5 w-3.5 text-[#2463EB]" />
                SMTP Dispatch
              </button>
            )}

            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#14263D] hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-slate-600" />
              Summary PDF
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2463EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>

            <button
              type="button"
              onClick={() => setConfirmResetOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Inline Reset Confirmation (no window.confirm) */}
        {confirmResetOpen && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900">
            <span>Clear all entered Site Survey Report data and uploaded photos?</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="rounded-md bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
              >
                Confirm Reset
              </button>
            </div>
          </div>
        )}

        {/* Inline Feedback Notice */}
        {notice && (
          <div
            className={`mt-3 flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium ${
              notice.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice.text}</span>
          </div>
        )}
      </div>

      {/* Mobile / Tablet Quick Section Jump Strip */}
      <div className="no-print xl:hidden overflow-x-auto pb-1">
        <div className="flex items-center gap-1.5 min-w-max">
          {SURVEY_NAV_SECTIONS.map((sec) => {
            const active = activeSectionId === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => scrollToSection(sec.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#14263D] text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:text-[#14263D]'
                }`}
              >
                {sec.num}. {sec.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Two-Column Survey Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Sticky Section Index Sidebar (Desktop) */}
        <aside className="no-print hidden xl:block xl:col-span-3 sticky top-20 rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3 px-2">
            Survey Sections
          </div>
          <nav className="space-y-0.5">
            {SURVEY_NAV_SECTIONS.map((sec) => {
              const active = activeSectionId === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => scrollToSection(sec.id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                    active
                      ? 'bg-slate-100 font-semibold text-[#14263D]'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-[#14263D]'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded text-[10px] font-mono font-bold ${
                      active ? 'bg-[#14263D] text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {sec.num}
                  </span>
                  <span className="truncate">{sec.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Live Overall Score Card */}
          <div className="mt-5 rounded-xl bg-[#14263D] p-4 text-center text-white">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Overall Site Score
            </div>
            <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#A9D600]">
              {scoreSummary.overall} / 100
            </div>
            <div className="mt-1 text-xs font-medium text-slate-200">
              {scoreSummary.rating ? scoreSummary.rating.label : 'Pending Scoring'}
            </div>
          </div>
        </aside>

        {/* Report Document Column */}
        <div className="xl:col-span-9 space-y-6">
          {/* REPORT COVER / EXECUTIVE HEADER */}
          <section className="rounded-xl border border-slate-200 border-t-4 border-t-[#8E0D0D] bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
              <div className="flex items-center gap-4">
                <img
                  src="/assets/aistudio/vinsharelogo_e0a967bd.png"
                  alt="Vinshar Integrated Services Pvt. Ltd."
                  className="h-14 w-auto object-contain"
                />
              </div>
              <div className="text-left sm:text-right">
                <div className="text-xs font-semibold text-[#8E0D0D]">
                  Integrated Facility Management
                </div>
                <h2 className="text-xl font-bold text-[#14263D] tracking-tight mt-0.5">
                  SITE SURVEY REPORT
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {getField('meta.location') || 'Thane, Maharashtra'} · Inspection &amp; Assessment
                </p>
              </div>
            </div>

            {/* Clean Scope Line */}
            <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
              <span className="font-semibold text-[#14263D]">Scope:</span>
              <span>HK Services</span>
              <span aria-hidden="true">·</span>
              <span>Technical / MEP</span>
              <span aria-hidden="true">·</span>
              <span>Club House</span>
              <span aria-hidden="true">·</span>
              <span>Garden Services</span>
              <span aria-hidden="true">·</span>
              <span>Safety &amp; Compliance</span>
            </div>

            {/* Cover Metadata Inputs */}
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 rounded-lg border border-slate-200 bg-slate-50/80 p-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Prepared By
                </label>
                <input
                  type="text"
                  value={getField('meta.preparedBy')}
                  onChange={(e) => setField('meta.preparedBy', e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Location
                </label>
                <input
                  type="text"
                  value={getField('meta.location')}
                  onChange={(e) => setField('meta.location', e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Survey Date
                </label>
                <input
                  type="date"
                  value={getField('meta.surveyDate')}
                  onChange={(e) => setField('meta.surveyDate', e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Client / Project Name
                </label>
                <input
                  type="text"
                  value={getField('meta.clientProject')}
                  onChange={(e) => setField('meta.clientProject', e.target.value)}
                  placeholder="Enter client / project name"
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Report Reference No.
                </label>
                <input
                  type="text"
                  value={getField('meta.refNo')}
                  onChange={(e) => setField('meta.refNo', e.target.value)}
                  placeholder="e.g. VIS/SSR/2025/001"
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                />
              </div>
            </div>

            {/* Executive Live KPI Strip */}
            <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                <div className="text-[11px] font-medium text-slate-500">Existing Manpower</div>
                <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[#14263D]">
                  {manpowerSummary.grand.existing}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">Total on-site deployment</div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                <div className="text-[11px] font-medium text-slate-500">Required Manpower</div>
                <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[#14263D]">
                  {manpowerSummary.grand.required}
                </div>
                <div
                  className={`mt-0.5 text-[11px] font-medium ${
                    manpowerSummary.grand.gap < 0
                      ? 'text-rose-700'
                      : manpowerSummary.grand.gap > 0
                      ? 'text-emerald-700'
                      : 'text-slate-500'
                  }`}
                >
                  {manpowerSummary.grand.gap < 0
                    ? `Shortfall: ${Math.abs(manpowerSummary.grand.gap)} staff`
                    : manpowerSummary.grand.gap > 0
                    ? `Surplus: +${manpowerSummary.grand.gap} staff`
                    : 'Balanced staffing'}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                <div className="text-[11px] font-medium text-slate-500">Safety Compliance</div>
                <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[#14263D]">
                  {safetyMetrics.pct}%
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  {safetyMetrics.yes} of {safetyMetrics.applicable || SAFETY_PARAMS.length} verified Yes
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                <div className="text-[11px] font-medium text-slate-500">Overall Site Score</div>
                <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[#14263D]">
                  {scoreSummary.overall} / 100
                </div>
                <div
                  className={`mt-0.5 text-[11px] font-semibold ${
                    scoreSummary.rating ? scoreSummary.rating.textClass : 'text-slate-500'
                  }`}
                >
                  {scoreSummary.rating ? scoreSummary.rating.label : 'Pending scoring'}
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 01: GENERAL SITE INFORMATION */}
          <section id="sec-1" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-6">
            <div className="border-b border-slate-200 pb-3 mb-4">
              <h2 className="text-base font-bold text-[#14263D]">
                01. General Site Information
              </h2>
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#14263D] text-white text-left">
                    <th className="px-3.5 py-2.5 font-semibold w-[38%]">Particulars</th>
                    <th className="px-3.5 py-2.5 font-semibold">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {GENERAL_INFO_FIELDS.map((label, idx) => {
                    const key = `general.f${idx}`;
                    const isDate = label === 'Date of Survey';
                    return (
                      <tr key={label} className="hover:bg-slate-50/70">
                        <td className="px-3.5 py-2 font-semibold text-[#14263D]">{label}</td>
                        <td className="px-3.5 py-2">
                          <input
                            type={isDate ? 'date' : 'text'}
                            value={getField(key)}
                            onChange={(e) => setField(key, e.target.value)}
                            placeholder={`Enter ${label.toLowerCase()}`}
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* SECTION 02: HK SERVICES */}
          <section id="sec-2" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-6">
            <div className="border-b border-slate-200 pb-3 mb-4">
              <h2 className="text-base font-bold text-[#14263D]">
                02. HK Services – Housekeeping Survey
              </h2>
            </div>

            {renderBannerStrip(SECTION_BANNERS.hk)}

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#14263D] text-white text-left">
                    <th className="px-3 py-2.5 font-semibold text-center w-14">Sr. No.</th>
                    <th className="px-3.5 py-2.5 font-semibold w-[34%]">Inspection Parameters</th>
                    <th className="px-3.5 py-2.5 font-semibold">Observation</th>
                    <th className="px-3.5 py-2.5 font-semibold w-44">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {HK_PARAMETERS.map((param, idx) => {
                    const obsKey = `hk.obs.${idx}`;
                    const statusKey = `hk.status.${idx}`;
                    const statusVal = getField(statusKey);
                    return (
                      <tr key={param} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 text-center font-mono tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-3.5 py-2 font-medium text-[#14263D]">{param}</td>
                        <td className="px-3.5 py-2">
                          <input
                            type="text"
                            value={getField(obsKey)}
                            onChange={(e) => setField(obsKey, e.target.value)}
                            placeholder="Enter observation..."
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                          />
                        </td>
                        <td className="px-3.5 py-2">
                          <select
                            value={statusVal}
                            onChange={(e) => setField(statusKey, e.target.value)}
                            className={`w-full rounded-md border px-2.5 py-1.5 text-xs focus:border-[#2463EB] focus:outline-none ${getStatusToneClass(statusVal)}`}
                          >
                            <option value="">-- Select --</option>
                            {INSPECTION_STATUS_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <h3 className="mt-6 mb-3 text-sm font-bold text-[#14263D]">HK Manpower Assessment</h3>
            {renderManpowerTable('hk', HK_MANPOWER, manpowerSummary.hk)}
          </section>

          {/* SECTION 03: TECHNICAL SERVICES – MEP SURVEY */}
          <section id="sec-3" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-6">
            <div className="border-b border-slate-200 pb-3 mb-4">
              <h2 className="text-base font-bold text-[#14263D]">
                03. Technical Services – MEP Survey
              </h2>
            </div>

            {renderBannerStrip(SECTION_BANNERS.tech)}

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#14263D] text-white text-left">
                    <th className="px-3 py-2.5 font-semibold text-center w-14">Sr. No.</th>
                    <th className="px-3.5 py-2.5 font-semibold w-[28%]">Equipment / System</th>
                    <th className="px-3.5 py-2.5 font-semibold w-28">Quantity</th>
                    <th className="px-3.5 py-2.5 font-semibold w-40">Condition</th>
                    <th className="px-3.5 py-2.5 font-semibold">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {MEP_SYSTEMS.map((sys, idx) => {
                    const qtyKey = `mep.qty.${idx}`;
                    const condKey = `mep.cond.${idx}`;
                    const remKey = `mep.rem.${idx}`;
                    const condVal = getField(condKey);
                    return (
                      <tr key={sys} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 text-center font-mono tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-3.5 py-2 font-medium text-[#14263D]">{sys}</td>
                        <td className="px-3.5 py-2">
                          <input
                            type="text"
                            value={getField(qtyKey)}
                            onChange={(e) => setField(qtyKey, e.target.value)}
                            placeholder="Qty"
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                          />
                        </td>
                        <td className="px-3.5 py-2">
                          <select
                            value={condVal}
                            onChange={(e) => setField(condKey, e.target.value)}
                            className={`w-full rounded-md border px-2.5 py-1.5 text-xs focus:border-[#2463EB] focus:outline-none ${getStatusToneClass(condVal)}`}
                          >
                            <option value="">-- Select --</option>
                            {MEP_CONDITION_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3.5 py-2">
                          <input
                            type="text"
                            value={getField(remKey)}
                            onChange={(e) => setField(remKey, e.target.value)}
                            placeholder="Remarks..."
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <h3 className="mt-6 mb-3 text-sm font-bold text-[#14263D]">
              Technical Manpower Requirement
            </h3>
            {renderManpowerTable('tech', TECH_MANPOWER, manpowerSummary.tech)}

            <h3 className="mt-6 mb-3 text-sm font-bold text-[#14263D]">
              Technical Documents Verification
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {TECH_DOCS.map((doc, idx) => {
                const key = `techDocs.${idx}`;
                const val = getField(key);
                return (
                  <div
                    key={doc}
                    className="flex items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2"
                  >
                    <span className="text-xs font-medium text-[#14263D]">{doc}</span>
                    <select
                      value={val}
                      onChange={(e) => setField(key, e.target.value)}
                      className={`w-32 shrink-0 rounded-md border px-2 py-1 text-xs focus:border-[#2463EB] focus:outline-none ${getStatusToneClass(val)}`}
                    >
                      <option value="">-- Status --</option>
                      {TECH_DOC_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </section>

          {/* SECTION 04: CLUB HOUSE SERVICES SURVEY */}
          <section id="sec-4" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-6">
            <div className="border-b border-slate-200 pb-3 mb-4">
              <h2 className="text-base font-bold text-[#14263D]">
                04. Club House Services Survey
              </h2>
            </div>

            {renderBannerStrip(SECTION_BANNERS.club)}

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#14263D] text-white text-left">
                    <th className="px-3 py-2.5 font-semibold text-center w-14">Sr. No.</th>
                    <th className="px-3.5 py-2.5 font-semibold w-[34%]">Inspection Parameters</th>
                    <th className="px-3.5 py-2.5 font-semibold">Observation</th>
                    <th className="px-3.5 py-2.5 font-semibold w-44">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {CLUB_PARAMETERS.map((param, idx) => {
                    const obsKey = `club.obs.${idx}`;
                    const statusKey = `club.status.${idx}`;
                    const statusVal = getField(statusKey);
                    return (
                      <tr key={param} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 text-center font-mono tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-3.5 py-2 font-medium text-[#14263D]">{param}</td>
                        <td className="px-3.5 py-2">
                          <input
                            type="text"
                            value={getField(obsKey)}
                            onChange={(e) => setField(obsKey, e.target.value)}
                            placeholder="Enter observation..."
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                          />
                        </td>
                        <td className="px-3.5 py-2">
                          <select
                            value={statusVal}
                            onChange={(e) => setField(statusKey, e.target.value)}
                            className={`w-full rounded-md border px-2.5 py-1.5 text-xs focus:border-[#2463EB] focus:outline-none ${getStatusToneClass(statusVal)}`}
                          >
                            <option value="">-- Select --</option>
                            {INSPECTION_STATUS_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <h3 className="mt-6 mb-3 text-sm font-bold text-[#14263D]">
              Club House Manpower Requirement
            </h3>
            {renderManpowerTable('club', CLUB_MANPOWER, manpowerSummary.club)}
          </section>

          {/* SECTION 05: GARDEN & LANDSCAPING SERVICES SURVEY */}
          <section id="sec-5" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-6">
            <div className="border-b border-slate-200 pb-3 mb-4">
              <h2 className="text-base font-bold text-[#14263D]">
                05. Garden &amp; Landscaping Services Survey
              </h2>
            </div>

            {renderBannerStrip(SECTION_BANNERS.garden)}

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#14263D] text-white text-left">
                    <th className="px-3 py-2.5 font-semibold text-center w-14">Sr. No.</th>
                    <th className="px-3.5 py-2.5 font-semibold w-[34%]">Inspection Parameters</th>
                    <th className="px-3.5 py-2.5 font-semibold">Observation</th>
                    <th className="px-3.5 py-2.5 font-semibold w-44">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {GARDEN_PARAMETERS.map((param, idx) => {
                    const obsKey = `garden.obs.${idx}`;
                    const statusKey = `garden.status.${idx}`;
                    const statusVal = getField(statusKey);
                    return (
                      <tr key={param} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 text-center font-mono tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-3.5 py-2 font-medium text-[#14263D]">{param}</td>
                        <td className="px-3.5 py-2">
                          <input
                            type="text"
                            value={getField(obsKey)}
                            onChange={(e) => setField(obsKey, e.target.value)}
                            placeholder="Enter observation..."
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                          />
                        </td>
                        <td className="px-3.5 py-2">
                          <select
                            value={statusVal}
                            onChange={(e) => setField(statusKey, e.target.value)}
                            className={`w-full rounded-md border px-2.5 py-1.5 text-xs focus:border-[#2463EB] focus:outline-none ${getStatusToneClass(statusVal)}`}
                          >
                            <option value="">-- Select --</option>
                            {INSPECTION_STATUS_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <h3 className="mt-6 mb-3 text-sm font-bold text-[#14263D]">
              Garden Manpower Requirement
            </h3>
            {renderManpowerTable('garden', GARDEN_MANPOWER, manpowerSummary.garden)}
          </section>

          {/* SECTION 06: OVERALL MANPOWER SUMMARY */}
          <section id="sec-6" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 mb-4">
              <h2 className="text-base font-bold text-[#14263D]">
                06. Overall Manpower Summary
              </h2>
              <span className="text-xs text-slate-500">Auto-synced from Sections 02 – 05</span>
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#14263D] text-white text-left">
                    <th className="px-3.5 py-2.5 font-semibold">Department</th>
                    <th className="px-3.5 py-2.5 font-semibold text-center w-36">Existing Staff</th>
                    <th className="px-3.5 py-2.5 font-semibold text-center w-36">Required Staff</th>
                    <th className="px-3.5 py-2.5 font-semibold text-center w-44">Net Gap / Variance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[
                    { label: 'Housekeeping', stats: manpowerSummary.hk },
                    { label: 'Technical Services', stats: manpowerSummary.tech },
                    { label: 'Club House', stats: manpowerSummary.club },
                    { label: 'Garden Services', stats: manpowerSummary.garden },
                  ].map((row) => {
                    const v = formatVarianceLabel(row.stats.gap);
                    return (
                      <tr key={row.label} className="hover:bg-slate-50/70">
                        <td className="px-3.5 py-2.5 font-semibold text-[#14263D]">{row.label}</td>
                        <td className="px-3.5 py-2.5 text-center font-mono tabular-nums">
                          {row.stats.existing}
                        </td>
                        <td className="px-3.5 py-2.5 text-center font-mono tabular-nums">
                          {row.stats.required}
                        </td>
                        <td className={`px-3.5 py-2.5 text-center font-mono tabular-nums ${v.cls}`}>
                          {v.text}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="bg-slate-100/90 font-bold text-[#14263D] border-t-2 border-slate-200">
                    <td className="px-3.5 py-2.5">Grand Total</td>
                    <td className="px-3.5 py-2.5 text-center font-mono tabular-nums">
                      {manpowerSummary.grand.existing}
                    </td>
                    <td className="px-3.5 py-2.5 text-center font-mono tabular-nums">
                      {manpowerSummary.grand.required}
                    </td>
                    <td
                      className={`px-3.5 py-2.5 text-center font-mono tabular-nums ${
                        formatVarianceLabel(manpowerSummary.grand.gap).cls
                      }`}
                    >
                      {formatVarianceLabel(manpowerSummary.grand.gap).text}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* SECTION 07: CONSUMABLES, MACHINERY & EQUIPMENT ASSESSMENT */}
          <section id="sec-7" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-6">
            <div className="border-b border-slate-200 pb-3 mb-4">
              <h2 className="text-base font-bold text-[#14263D]">
                07. Consumables, Machinery &amp; Equipment Assessment
              </h2>
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#14263D] text-white text-left">
                    <th className="px-3.5 py-2.5 font-semibold w-32">Department</th>
                    <th className="px-3.5 py-2.5 font-semibold">Equipment / Material</th>
                    <th className="px-3.5 py-2.5 font-semibold text-center w-28">Existing Qty.</th>
                    <th className="px-3.5 py-2.5 font-semibold text-center w-28">Required Qty.</th>
                    <th className="px-3.5 py-2.5 font-semibold text-center w-36">Shortfall</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {EQUIPMENT_LIST.map((eq, idx) => {
                    const exKey = `equip.ex.${idx}`;
                    const reqKey = `equip.req.${idx}`;
                    const diff = parseNum(getField(exKey)) - parseNum(getField(reqKey));
                    const v = formatVarianceLabel(diff);
                    return (
                      <tr key={`${eq.dept}-${eq.item}`} className="hover:bg-slate-50/70">
                        <td className="px-3.5 py-2 font-semibold text-[#14263D]">{eq.dept}</td>
                        <td className="px-3.5 py-2 text-[#14263D]">{eq.item}</td>
                        <td className="px-3.5 py-2">
                          <input
                            type="number"
                            min={0}
                            value={getField(exKey)}
                            onChange={(e) => setField(exKey, e.target.value)}
                            placeholder="0"
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-center font-mono tabular-nums text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                          />
                        </td>
                        <td className="px-3.5 py-2">
                          <input
                            type="number"
                            min={0}
                            value={getField(reqKey)}
                            onChange={(e) => setField(reqKey, e.target.value)}
                            placeholder="0"
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-center font-mono tabular-nums text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                          />
                        </td>
                        <td className={`px-3.5 py-2 text-center font-mono tabular-nums ${v.cls}`}>
                          {v.text}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* SECTION 08: SAFETY, COMPLIANCE & DOCUMENTATION */}
          <section id="sec-8" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 mb-4">
              <h2 className="text-base font-bold text-[#14263D]">
                08. Safety, Compliance &amp; Documentation
              </h2>
              <span className="font-mono text-xs text-slate-600 tabular-nums">
                Compliance Score: {safetyMetrics.pct}% ({safetyMetrics.yes}/{safetyMetrics.applicable || SAFETY_PARAMS.length})
              </span>
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#14263D] text-white text-left">
                    <th className="px-3 py-2.5 font-semibold text-center w-14">Sr. No.</th>
                    <th className="px-3.5 py-2.5 font-semibold w-[34%]">Compliance Parameters</th>
                    <th className="px-3.5 py-2.5 font-semibold w-36">Available</th>
                    <th className="px-3.5 py-2.5 font-semibold">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {SAFETY_PARAMS.map((param, idx) => {
                    const availKey = `safety.avail.${idx}`;
                    const remKey = `safety.rem.${idx}`;
                    const availVal = getField(availKey);
                    return (
                      <tr key={param} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 text-center font-mono tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-3.5 py-2 font-medium text-[#14263D]">{param}</td>
                        <td className="px-3.5 py-2">
                          <select
                            value={availVal}
                            onChange={(e) => setField(availKey, e.target.value)}
                            className={`w-full rounded-md border px-2.5 py-1.5 text-xs focus:border-[#2463EB] focus:outline-none ${getStatusToneClass(availVal)}`}
                          >
                            <option value="">-- Select --</option>
                            {SAFETY_AVAIL_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3.5 py-2">
                          <input
                            type="text"
                            value={getField(remKey)}
                            onChange={(e) => setField(remKey, e.target.value)}
                            placeholder="Remarks..."
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* SECTION 09: KEY OBSERVATIONS & RECOMMENDATIONS */}
          <section id="sec-9" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-6">
            <div className="border-b border-slate-200 pb-3 mb-4">
              <h2 className="text-base font-bold text-[#14263D]">
                09. Key Observations &amp; Recommendations
              </h2>
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#14263D] text-white text-left">
                    <th className="px-3 py-2.5 font-semibold text-center w-14">Sr. No.</th>
                    <th className="px-3.5 py-2.5 font-semibold w-32">Department</th>
                    <th className="px-3.5 py-2.5 font-semibold">Observation / Gap</th>
                    <th className="px-3.5 py-2.5 font-semibold">Recommended Action</th>
                    <th className="px-3.5 py-2.5 font-semibold w-36">Priority</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {OBSERVATION_DEPTS.map((dept, idx) => {
                    const gapKey = `obs.gap.${idx}`;
                    const actKey = `obs.act.${idx}`;
                    const prioKey = `obs.prio.${idx}`;
                    const prioVal = getField(prioKey);
                    return (
                      <tr key={dept} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 text-center font-mono tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-3.5 py-2 font-semibold text-[#14263D]">{dept}</td>
                        <td className="px-3.5 py-2">
                          <input
                            type="text"
                            value={getField(gapKey)}
                            onChange={(e) => setField(gapKey, e.target.value)}
                            placeholder="Key observation / gap..."
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                          />
                        </td>
                        <td className="px-3.5 py-2">
                          <input
                            type="text"
                            value={getField(actKey)}
                            onChange={(e) => setField(actKey, e.target.value)}
                            placeholder="Recommended corrective action..."
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                          />
                        </td>
                        <td className="px-3.5 py-2">
                          <select
                            value={prioVal}
                            onChange={(e) => setField(prioKey, e.target.value)}
                            className={`w-full rounded-md border px-2.5 py-1.5 text-xs focus:border-[#2463EB] focus:outline-none ${getStatusToneClass(prioVal)}`}
                          >
                            <option value="">-- Priority --</option>
                            {PRIORITY_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* SECTION 10: OVERALL SITE ASSESSMENT */}
          <section id="sec-10" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-6">
            <div className="border-b border-slate-200 pb-3 mb-4">
              <h2 className="text-base font-bold text-[#14263D]">
                10. Overall Site Assessment
              </h2>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#14263D] text-white text-left">
                    <th className="px-3.5 py-2.5 font-semibold">Department</th>
                    <th className="px-3.5 py-2.5 font-semibold text-center w-40">
                      Score (out of 100)
                    </th>
                    <th className="px-3.5 py-2.5 font-semibold w-64">
                      Visual Performance &amp; Rating
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ASSESSMENT_DEPTS.map((dept) => {
                    const key = `score.${dept.key}`;
                    const scoreVal = scoreSummary.byDept[dept.key];
                    const rating = scoreVal !== null ? getScoreRating(scoreVal) : null;
                    return (
                      <tr key={dept.key} className="hover:bg-slate-50/70">
                        <td className="px-3.5 py-2.5 font-semibold text-[#14263D]">{dept.label}</td>
                        <td className="px-3.5 py-2.5">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={getField(key)}
                            onChange={(e) => setField(key, e.target.value)}
                            placeholder="0 - 100"
                            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-center font-mono tabular-nums text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                          />
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs font-semibold">
                              <span className={rating ? rating.textClass : 'text-slate-400'}>
                                {rating ? rating.label : '--'}
                              </span>
                              <span className="font-mono tabular-nums text-slate-500">
                                {scoreVal !== null ? `${scoreVal}%` : '0%'}
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                  width: `${scoreVal ?? 0}%`,
                                  backgroundColor: rating ? rating.barColor : '#94A3B8',
                                }}
                              />
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="bg-slate-100/90 font-bold text-[#14263D] border-t-2 border-slate-200">
                    <td className="px-3.5 py-3">Overall Score</td>
                    <td className="px-3.5 py-3 text-center font-mono tabular-nums">
                      {scoreSummary.overall} / 100
                    </td>
                    <td
                      className={`px-3.5 py-3 ${
                        scoreSummary.rating ? scoreSummary.rating.textClass : 'text-slate-500'
                      }`}
                    >
                      {scoreSummary.rating ? scoreSummary.rating.label : '--'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="mt-5">
              <div className="text-xs font-bold text-[#14263D] mb-2.5">
                Suggested Rating Criteria
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs font-semibold">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-900">
                  90–100: Excellent
                </div>
                <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-blue-900">
                  75–89: Good
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                  60–74: Satisfactory
                </div>
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900">
                  Below 60: Improvement Required
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 11: PHOTOGRAPHIC EVIDENCE */}
          <section id="sec-11" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 mb-4">
              <h2 className="text-base font-bold text-[#14263D]">
                11. Photographic Evidence
              </h2>
              <span className="text-xs text-slate-500">
                Upload site photos directly or retain default zone schematics
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {EVIDENCE_SLOTS.map((slot) => {
                const storageKey = `ev-${slot.key}`;
                const captionKey = `evCaption.${slot.key}`;
                const hasCustom = Boolean(survey.customImages[storageKey]);
                const imgSrc =
                  survey.customImages[storageKey] ||
                  buildFacilitySvgPlaceholder(slot.title, slot.subtitle, slot.accent, slot.visualKey);
                return (
                  <div
                    key={slot.key}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2.5"
                  >
                    <h4 className="text-xs font-bold text-[#14263D] leading-snug min-h-[2rem]">
                      {slot.title}
                    </h4>
                    <div className="overflow-hidden rounded-lg border border-slate-200 bg-[#14263D] aspect-[16/10]">
                      <img
                        src={imgSrc}
                        alt={slot.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="no-print flex items-center justify-between gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-[#14263D] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 whitespace-nowrap">
                        <Camera className="h-3 w-3" />
                        Upload Photo
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            handleUploadImage(storageKey, e.target.files?.[0]);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {hasCustom && (
                        <button
                          type="button"
                          onClick={() => handleResetImage(storageKey)}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap"
                        >
                          Use Default
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={getField(captionKey)}
                      onChange={(e) => setField(captionKey, e.target.value)}
                      placeholder="Photo caption / location note..."
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                    />
                  </div>
                );
              })}
            </div>
          </section>

          {/* SECTION 12: FINAL SURVEY REMARKS */}
          <section id="sec-12" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-6">
            <div className="border-b border-slate-200 pb-3 mb-4">
              <h2 className="text-base font-bold text-[#14263D]">
                12. Final Survey Remarks
              </h2>
            </div>
            <div className="space-y-4">
              {[
                {
                  key: 'remarks.overall',
                  label: 'Overall Site Condition',
                  placeholder: 'Summarize overall condition of the premises...',
                },
                {
                  key: 'remarks.challenges',
                  label: 'Major Operational Challenges',
                  placeholder: 'List key operational bottlenecks observed during inspection...',
                },
                {
                  key: 'remarks.immediate',
                  label: 'Immediate Improvement Required',
                  placeholder: 'Highlight urgent corrective measures required...',
                },
                {
                  key: 'remarks.manpower',
                  label: 'Additional Manpower / Equipment Required',
                  placeholder: 'Specify recommended manpower or machinery additions...',
                },
                {
                  key: 'remarks.proposed',
                  label: 'Proposed Facility Management Recommendations',
                  placeholder: "Outline Vinshar's proposed integrated facility management plan...",
                },
              ].map((item) => (
                <div key={item.key}>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {item.label}
                  </label>
                  <textarea
                    rows={3}
                    value={getField(item.key)}
                    onChange={(e) => setField(item.key, e.target.value)}
                    placeholder={item.placeholder}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-[#14263D] leading-relaxed focus:border-[#2463EB] focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* SECTION 13: APPROVAL & SIGNATURES */}
          <section id="sec-13" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-6">
            <div className="border-b border-slate-200 pb-3 mb-4">
              <h2 className="text-base font-bold text-[#14263D]">
                13. Approval &amp; Signatures
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                {
                  heading: 'Prepared By',
                  nameKey: 'sig.preparedName',
                  desigKey: 'sig.preparedDesig',
                  desigPlaceholder: 'e.g. Operations Manager',
                },
                {
                  heading: 'Verified By',
                  nameKey: 'sig.verifiedName',
                  desigKey: 'sig.verifiedDesig',
                  desigPlaceholder: 'e.g. Facility Head / AGM',
                },
                {
                  heading: 'Client Representative',
                  nameKey: 'sig.clientName',
                  desigKey: 'sig.clientDesig',
                  desigPlaceholder: 'e.g. Society Secretary / Chairman',
                },
              ].map((sig) => (
                <div
                  key={sig.heading}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col gap-3"
                >
                  <h4 className="text-xs font-bold text-[#14263D] border-b border-slate-200 pb-2">
                    {sig.heading}
                  </h4>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Name
                    </label>
                    <input
                      type="text"
                      value={getField(sig.nameKey)}
                      onChange={(e) => setField(sig.nameKey, e.target.value)}
                      placeholder="Full Name"
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Designation
                    </label>
                    <input
                      type="text"
                      value={getField(sig.desigKey)}
                      onChange={(e) => setField(sig.desigKey, e.target.value)}
                      placeholder={sig.desigPlaceholder}
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#14263D] focus:border-[#2463EB] focus:outline-none"
                    />
                  </div>
                  <div className="mt-2 flex h-12 items-end border-b border-dashed border-slate-400 pb-1 text-[11px] text-slate-400">
                    Signature &amp; Stamp
                  </div>
                </div>
              ))}
            </div>
          </section>

          <footer className="text-center text-xs text-slate-500 py-2">
            <span className="font-semibold text-[#14263D]">
              VINSHAR INTEGRATED SERVICES PVT. LTD.
            </span>{' '}
            · Thane, Maharashtra · Integrated Facility Management Site Survey Report
          </footer>
        </div>
      </div>
    </div>
  );
};
