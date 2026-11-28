"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import type { ListItem, ParamDef, ParamValue } from "@/lib/parts";

const HELP = "text-xs leading-relaxed text-muted-foreground";

export function ParamField({
  def,
  value,
  onChange,
  disabled,
}: {
  def: ParamDef;
  value: ParamValue;
  onChange: (v: ParamValue) => void;
  disabled?: boolean;
}) {
  const id = `p-${def.key}`;
  const helpId = def.help ? `${id}-help` : undefined;

  if (def.type === "boolean") {
    return (
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-0.5">
          <Label htmlFor={id} className="text-[13px] font-medium">
            {def.label}
          </Label>
          {def.help && (
            <p id={helpId} className={HELP}>
              {def.help}
            </p>
          )}
        </div>
        <Switch
          id={id}
          className="mt-0.5"
          checked={Boolean(value)}
          onCheckedChange={(c) => onChange(c)}
          disabled={disabled}
          aria-describedby={helpId}
        />
      </div>
    );
  }

  if (def.type === "select") {
    return (
      <div className="space-y-1.5">
        <Label htmlFor={id} className="text-[13px] font-medium">
          {def.label}
        </Label>
        <Select
          items={def.options}
          value={String(value)}
          onValueChange={(v) => v != null && onChange(String(v))}
          disabled={disabled}
        >
          <SelectTrigger id={id} className="w-full text-[13px]" aria-describedby={helpId}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {def.options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {def.help && (
          <p id={helpId} className={HELP}>
            {def.help}
          </p>
        )}
      </div>
    );
  }

  if (def.type === "list") return null; // rendered by ListField, which needs the add state

  return <NumberField def={def} id={id} value={Number(value)} onChange={onChange} disabled={disabled} />;
}

type ListDef = Extract<ParamDef, { type: "list" }>;

/** A list of entries with their own fields, plus add and remove controls. */
export function ListField({
  def,
  value,
  onChange,
  next,
}: {
  def: ListDef;
  value: ListItem[];
  onChange: (v: ListItem[]) => void;
  /** What "add" appends (null = can't add) and the note under the button. */
  next: ReturnType<ListDef["next"]>;
}) {
  return (
    <div className="space-y-3">
      {value.map((item, i) => (
        <div key={i} className="space-y-4 border bg-background p-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-[13px] font-[650]">{def.itemLabel(i)}</h4>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => onChange(value.filter((_, j) => j !== i))}
              aria-label={`Remove ${def.itemLabel(i)}`}
              title={`Remove ${def.itemLabel(i)}`}
            >
              <X />
            </Button>
          </div>
          {def.fields.map((field) => (
            <NumberField
              key={field.key}
              def={field}
              id={`p-${def.key}-${i}-${field.key}`}
              value={Number(item[field.key])}
              onChange={(v) => onChange(value.map((it, j) => (j === i ? { ...it, [field.key]: v } : it)))}
            />
          ))}
        </div>
      ))}
      <Button
        variant="outline"
        size="sm"
        className="w-full"
        disabled={!next.item}
        onClick={() => next.item && onChange([...value, next.item])}
      >
        <Plus /> {def.addLabel}
      </Button>
      <p className={HELP}>
        {next.note}
        {value.length === 0 && def.help ? ` ${def.help}` : ""}
      </p>
    </div>
  );
}

function NumberField({
  def,
  id,
  value,
  onChange,
  disabled,
}: {
  def: Extract<ParamDef, { type: "number" }>;
  id: string;
  value: number;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  // What is being typed. Kept apart from the value so a half-typed or
  // out-of-range number is not rewritten under the cursor.
  const [draft, setDraft] = useState<string | null>(null);
  const helpId = def.help ? `${id}-help` : undefined;
  const clamp = (v: number) => Math.min(Math.max(v, def.min), def.max);
  const typed = draft === null ? NaN : parseFloat(draft);
  const invalid = draft !== null && !(typed >= def.min && typed <= def.max);

  return (
    <div className={disabled ? "space-y-2 opacity-50" : "space-y-2"}>
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={id} className="text-[13px] font-medium">
          {def.label}
        </Label>
        <div className="relative">
          <Input
            id={id}
            type="number"
            inputMode="decimal"
            className={`h-7 w-[88px] text-right text-[13px] tabular-nums md:text-[13px] ${def.unit ? "pr-8" : ""}`}
            value={draft ?? (Number.isFinite(value) ? value : "")}
            min={def.min}
            max={def.max}
            step={def.step}
            disabled={disabled}
            aria-invalid={invalid || undefined}
            aria-describedby={helpId}
            onChange={(e) => {
              setDraft(e.target.value);
              const v = parseFloat(e.target.value);
              if (v >= def.min && v <= def.max) onChange(v);
            }}
            onBlur={() => {
              if (Number.isFinite(typed)) onChange(clamp(typed));
              setDraft(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
          {def.unit && (
            <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-[11px] text-muted-foreground">
              {def.unit}
            </span>
          )}
        </div>
      </div>
      <Slider
        aria-label={def.label}
        value={Number.isFinite(value) ? clamp(value) : def.min}
        min={def.min}
        max={def.max}
        step={def.step}
        disabled={disabled}
        onValueChange={(v) => {
          setDraft(null);
          onChange(Array.isArray(v) ? v[0] : (v as number));
        }}
      />
      {invalid ? (
        <p className="text-xs text-destructive">
          Enter a value from {def.min} to {def.max}
          {def.unit ? ` ${def.unit}` : ""}.
        </p>
      ) : (
        def.help && (
          <p id={helpId} className={HELP}>
            {def.help}
          </p>
        )
      )}
    </div>
  );
}
