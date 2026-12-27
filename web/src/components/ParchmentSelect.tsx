import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown } from "lucide-react";

export interface ParchmentSelectOption {
  value: string;
  label: string;
}

interface ParchmentSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: ParchmentSelectOption[];
  ariaLabel?: string;
  icon?: ReactNode;
  variant?: "field" | "pill";
  className?: string;
  buttonClassName?: string;
  menuClassName?: string;
  placeholder?: string;
  disabled?: boolean;
}

export function ParchmentSelect({
  value,
  onChange,
  options,
  ariaLabel,
  icon,
  variant = "field",
  className = "",
  buttonClassName = "",
  menuClassName = "",
  placeholder = "Select...",
  disabled = false,
}: ParchmentSelectProps) {
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(() =>
    Math.max(
      0,
      options.findIndex((o) => o.value === value)
    )
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxId = useId();

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  useEffect(() => {
    if (!open) return;
    setHighlightedIndex(selectedIndex >= 0 ? selectedIndex : 0);
  }, [open, selectedIndex]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
    };
  }, [open]);

  const commitOption = (index: number) => {
    const opt = options[index];
    if (!opt) return;
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled || options.length === 0) return;

    if (!open) {
      if (
        event.key === "ArrowDown" ||
        event.key === "ArrowUp" ||
        event.key === "Enter" ||
        event.key === " "
      ) {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setHighlightedIndex((prev) => (prev + 1) % options.length);
        break;
      case "ArrowUp":
        event.preventDefault();
        setHighlightedIndex((prev) => (prev - 1 + options.length) % options.length);
        break;
      case "Home":
        event.preventDefault();
        setHighlightedIndex(0);
        break;
      case "End":
        event.preventDefault();
        setHighlightedIndex(options.length - 1);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        commitOption(highlightedIndex);
        break;
      case "Escape":
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        break;
      case "Tab":
        setOpen(false);
        break;
      default:
        break;
    }
  };

  const activeDescendantId =
    open && options[highlightedIndex]
      ? `${listboxId}-opt-${highlightedIndex}`
      : undefined;

  const baseTriggerClass =
    variant === "pill"
      ? "inline-flex w-full items-center justify-between gap-2 rounded-full border border-[#8C6239]/30 bg-[#FBF6EC] pl-3 pr-2.5 py-1.5 text-xs font-extrabold text-[#2C221A] shadow-[0_1px_2px_rgba(140,98,57,0.12)] transition hover:bg-[#F3EADA] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3B7A57]/45 disabled:opacity-50"
      : "inline-flex w-full items-center justify-between gap-2.5 rounded-lg border border-[#8C6239]/30 bg-[#FBF6EC] pl-3 pr-2.5 py-2 text-xs font-bold text-[#2C221A] shadow-[0_1px_2px_rgba(140,98,57,0.08)] transition hover:bg-[#F3EADA] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3B7A57]/45 disabled:opacity-50";

  return (
    <div ref={containerRef} className={`relative min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={activeDescendantId}
        disabled={disabled}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        onKeyDown={handleKeyDown}
        className={`${baseTriggerClass} ${buttonClassName}`}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {icon && <span className="shrink-0 text-[#8C6239]">{icon}</span>}
          <span className="truncate">{selectedOption ? selectedOption.label : placeholder}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`h-3.5 w-3.5 shrink-0 text-[#8C6239] transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.ul
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
            className={`absolute left-0 z-50 mt-1.5 max-h-60 min-w-full overflow-y-auto overflow-x-hidden rounded-xl border border-[#8C6239]/30 bg-[#FBF6EC] p-1 text-left shadow-[0_12px_28px_-10px_rgba(44,34,26,0.28),0_2px_6px_rgba(140,98,57,0.14)] ${menuClassName}`}
          >
            {options.map((option, index) => {
              const isSelected = option.value === value;
              const isHighlighted = index === highlightedIndex;
              return (
                <li
                  key={option.value}
                  id={`${listboxId}-opt-${index}`}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlightedIndex(index)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    commitOption(index);
                  }}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-xs transition-colors ${
                    isHighlighted ? "bg-[#F3EADA]" : "bg-transparent"
                  } ${
                    isSelected
                      ? "font-extrabold text-[#2C221A]"
                      : "font-bold text-[#2C221A]"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full transition-opacity ${
                        isSelected ? "bg-[#3B7A57] opacity-100" : "opacity-0"
                      }`}
                    />
                    <span className="truncate">{option.label}</span>
                  </span>
                  {isSelected && (
                    <Check
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0 text-[#3B7A57]"
                    />
                  )}
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
