"use client";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
}

export function Modal({ open, onClose, title, children, actions }: ModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-6"
      onClick={onClose}
    >
      <div
        className="bg-surface rounded-3xl p-6 w-full max-w-[320px] shadow-[0_16px_48px_rgba(0,0,0,0.2)] animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-lg font-bold text-text-primary mb-2.5">{title}</h3>
        <div className="text-sm text-text-secondary leading-relaxed mb-5">
          {children}
        </div>
        {actions && <div className="flex gap-2.5">{actions}</div>}
      </div>
    </div>
  );
}
