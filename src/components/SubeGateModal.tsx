import { AlertTriangle, Lock } from 'lucide-react';
import { useState } from 'react';
import {
  formatSubeLabel,
  SCHOOL_GRADES,
  SCHOOL_SECTIONS,
  SchoolType,
} from '../tournament/classes';

interface SubeGateModalProps {
  onConfirm: (className: string) => void;
}

export function SubeGateModal({ onConfirm }: SubeGateModalProps) {
  const [schoolType, setSchoolType] = useState<SchoolType>('ortaokul');
  const [grade, setGrade] = useState<string>('5');
  const [section, setSection] = useState<string>('A');

  const selectedSube = formatSubeLabel(grade, section, schoolType);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(selectedSube);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#181613] text-[#EFE9DE] flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-[430px] bg-[#211E1A] border border-[#352F27] rounded-2xl p-6 sm:p-7 shadow-2xl animate-modal-in">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="text-center space-y-1">
            <div
              className="text-2xl font-semibold tracking-tight text-[#F5EFE3]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Satranç
            </div>
            <h1 className="text-base font-semibold text-[#EFE9DE]">
              Şubenizi Seçin
            </h1>
            <p className="text-xs text-[#A89E8E]">
              Oyuna başlamak için okul türü, sınıf ve şubenizi işaretleyin.
            </p>
          </div>

          {/* Selected preview */}
          <div className="flex items-center justify-between px-4 py-2.5 rounded-lg bg-[#181613] border border-[#352F27]">
            <span className="text-xs text-[#9E9484]">Seçili Şube</span>
            <span className="text-lg font-mono font-semibold text-[#C99B42]">
              {selectedSube}
            </span>
          </div>

          {/* School type selector */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#C8BEAE]">
              Okul Türü
            </label>
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#181613] rounded-lg">
              {(
                [
                  { id: 'ortaokul', label: 'Ortaokul' },
                  { id: 'imamhatip', label: 'İmam Hatip' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSchoolType(opt.id)}
                  className={`py-2 text-xs font-medium rounded-md transition-colors ${
                    schoolType === opt.id
                      ? 'bg-[#C99B42] text-[#1A1612] font-semibold'
                      : 'text-[#CFC6B8] hover:bg-[#2A251F]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Grade selector */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#C8BEAE]">Sınıf</label>
            <div className="grid grid-cols-4 gap-1.5 p-1 bg-[#181613] rounded-lg">
              {SCHOOL_GRADES.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGrade(g)}
                  className={`py-2 text-xs font-medium rounded-md transition-colors tabular-nums ${
                    grade === g
                      ? 'bg-[#C99B42] text-[#1A1612] font-semibold'
                      : 'text-[#CFC6B8] hover:bg-[#2A251F]'
                  }`}
                >
                  {g}. Sınıf
                </button>
              ))}
            </div>
          </div>

          {/* Section selector (7x4 grid — full Turkish alphabet including T) */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#C8BEAE]">Şube</label>
            <div className="grid grid-cols-7 gap-1 p-1 bg-[#181613] rounded-lg">
              {SCHOOL_SECTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSection(s)}
                  className={`py-1.5 text-sm font-mono font-medium rounded-md transition-colors ${
                    section === s
                      ? 'bg-[#C99B42] text-[#1A1612] font-semibold'
                      : 'text-[#CFC6B8] hover:bg-[#2A251F]'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#C99B42] hover:bg-[#D7AA52] text-[#1A1612] text-sm font-semibold transition-colors"
            >
              <Lock className="w-4 h-4" />
              {selectedSube} ile Başla
            </button>

            <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-[#2C2117] border border-[#6B4A23] text-xs text-[#F2C38B] leading-relaxed">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#E5A34E]" />
              <span>
                <strong>Uyarı:</strong> Seçtiğiniz şube kalıcı olarak
                kaydedilir ve sonradan değiştirilemez.
              </span>
            </div>
          </div>
        </form>
      </div>
      <span className="fixed bottom-2 left-3 z-50 pointer-events-none select-none text-[10px] tracking-wide text-[#7D7364]/75">
        made by cinar
      </span>
    </div>
  );
}
