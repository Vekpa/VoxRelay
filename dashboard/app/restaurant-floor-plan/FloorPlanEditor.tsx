"use client";

import {
  Circle,
  Copy,
  Grid2X2,
  Link2,
  Plus,
  RectangleHorizontal,
  RotateCcw,
  Save,
  Trash2
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  archiveDiningAreaAction,
  createTableCombinationAction,
  createDiningAreaAction,
  deleteTableCombinationAction,
  renameDiningAreaAction,
  saveFloorPlanAction
} from "./actions";

export type FloorTable = {
  id: string;
  name: string;
  capacityMin: number;
  capacityMax: number;
  shape: "RECTANGLE" | "ROUND";
  positionX: number;
  positionY: number;
  width: number;
  height: number;
  rotation: number;
  isReservable: boolean;
};

export type FloorArea = {
  id: string;
  name: string;
  canvasWidth: number;
  canvasHeight: number;
  tables: FloorTable[];
};

export type FloorCombination = {
  id: string;
  name: string;
  capacityMin: number;
  capacityMax: number;
  areaId: string;
  areaName: string;
  tables: Array<{ id: string; name: string }>;
};

type DragState = {
  tableId: string;
  startX: number;
  startY: number;
  originalX: number;
  originalY: number;
};

export function FloorPlanEditor({
  clientId,
  initialAreas,
  initialCombinations
}: {
  clientId: string;
  initialAreas: FloorArea[];
  initialCombinations: FloorCombination[];
}) {
  const [areas, setAreas] = useState(initialAreas);
  const [combinations, setCombinations] = useState(initialCombinations);
  const [selectedAreaId, setSelectedAreaId] = useState(initialAreas[0]?.id || "");
  const [selectedTableId, setSelectedTableId] = useState(initialAreas[0]?.tables[0]?.id || "");
  const [deletedByArea, setDeletedByArea] = useState<Record<string, string[]>>({});
  const [newAreaName, setNewAreaName] = useState("");
  const [status, setStatus] = useState<{ tone: "idle" | "saving" | "success" | "error"; text: string }>({
    tone: "idle",
    text: "Povucite stolove i spremite raspored kada završite."
  });
  const canvasRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);

  const area = areas.find((item) => item.id === selectedAreaId) || areas[0];
  const selectedTable = area?.tables.find((table) => table.id === selectedTableId) || null;
  const activeAreaIndex = areas.findIndex((item) => item.id === area?.id);

  const tableStats = useMemo(() => {
    if (!area) return { tables: 0, seats: 0 };
    return {
      tables: area.tables.length,
      seats: area.tables.reduce((sum, table) => sum + table.capacityMax, 0)
    };
  }, [area]);

  if (!area) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center">
        <Grid2X2 className="mx-auto h-8 w-8 text-slate-400" />
        <h2 className="mt-3 font-bold text-slate-950">Nema aktivne prostorije</h2>
        <p className="mt-1 text-sm text-slate-500">Dodajte prvu prostoriju kako biste počeli slagati stolove.</p>
        <AreaCreator
          value={newAreaName}
          onChange={setNewAreaName}
          onCreate={() => createArea()}
          busy={status.tone === "saving"}
        />
      </div>
    );
  }

  function updateArea(updater: (current: FloorArea) => FloorArea) {
    setAreas((current) => current.map((item) => item.id === area.id ? updater(item) : item));
    if (status.tone !== "saving") {
      setStatus({ tone: "idle", text: "Imate nespremljene promjene." });
    }
  }

  function updateTable(tableId: string, patch: Partial<FloorTable>) {
    updateArea((current) => ({
      ...current,
      tables: current.tables.map((table) => table.id === tableId ? { ...table, ...patch } : table)
    }));
  }

  function addTable() {
    const nextNumber = nextTableName(area.tables);
    const offset = (area.tables.length % 6) * 28;
    const table: FloorTable = {
      id: `new-${crypto.randomUUID()}`,
      name: nextNumber,
      capacityMin: 1,
      capacityMax: 4,
      shape: "RECTANGLE",
      positionX: 40 + offset,
      positionY: 40 + offset,
      width: 130,
      height: 85,
      rotation: 0,
      isReservable: true
    };
    updateArea((current) => ({ ...current, tables: [...current.tables, table] }));
    setSelectedTableId(table.id);
  }

  function duplicateTable() {
    if (!selectedTable) return;
    const copy: FloorTable = {
      ...selectedTable,
      id: `new-${crypto.randomUUID()}`,
      name: nextTableName(area.tables),
      positionX: Math.min(area.canvasWidth - selectedTable.width, selectedTable.positionX + 30),
      positionY: Math.min(area.canvasHeight - selectedTable.height, selectedTable.positionY + 30)
    };
    updateArea((current) => ({ ...current, tables: [...current.tables, copy] }));
    setSelectedTableId(copy.id);
  }

  function removeTable() {
    if (!selectedTable) return;
    if (!window.confirm(`Ukloniti stol ${selectedTable.name} iz aktivnog tlocrta?`)) return;
    if (!selectedTable.id.startsWith("new-")) {
      setDeletedByArea((current) => ({
        ...current,
        [area.id]: [...(current[area.id] || []), selectedTable.id]
      }));
    }
    updateArea((current) => ({
      ...current,
      tables: current.tables.filter((table) => table.id !== selectedTable.id)
    }));
    setSelectedTableId("");
  }

  async function save() {
    setStatus({ tone: "saving", text: "Spremanje tlocrta..." });
    try {
      const saved = await saveFloorPlanAction(clientId, area.id, {
        canvasWidth: area.canvasWidth,
        canvasHeight: area.canvasHeight,
        tables: area.tables,
        deletedTableIds: deletedByArea[area.id] || []
      }) as FloorArea;
      setAreas((current) => current.map((item) => item.id === saved.id ? saved : item));
      setDeletedByArea((current) => ({ ...current, [area.id]: [] }));
      setSelectedTableId(saved.tables.some((table) => table.id === selectedTableId) ? selectedTableId : saved.tables[0]?.id || "");
      setStatus({ tone: "success", text: "Tlocrt je spremljen." });
      window.setTimeout(() => {
        setStatus((current) => current.tone === "success"
          ? { tone: "idle", text: "Sve promjene su spremljene." }
          : current);
      }, 1800);
    } catch (error) {
      setStatus({ tone: "error", text: errorMessage(error) });
    }
  }

  async function createArea() {
    if (!newAreaName.trim()) return;
    setStatus({ tone: "saving", text: "Dodavanje prostorije..." });
    try {
      const created = await createDiningAreaAction(clientId, newAreaName) as FloorArea;
      setAreas((current) => [...current, created]);
      setSelectedAreaId(created.id);
      setSelectedTableId("");
      setNewAreaName("");
      setStatus({ tone: "success", text: "Prostorija je dodana." });
    } catch (error) {
      setStatus({ tone: "error", text: errorMessage(error) });
    }
  }

  async function renameArea() {
    setStatus({ tone: "saving", text: "Spremanje naziva..." });
    try {
      const result = await renameDiningAreaAction(clientId, area.id, area.name);
      setAreas((current) => current.map((item) => item.id === area.id ? { ...item, name: result.name } : item));
      setStatus({ tone: "success", text: "Naziv prostorije je spremljen." });
    } catch (error) {
      setStatus({ tone: "error", text: errorMessage(error) });
    }
  }

  async function archiveArea() {
    if (!window.confirm(`Arhivirati prostoriju "${area.name}" i sve njezine stolove?`)) return;
    setStatus({ tone: "saving", text: "Arhiviranje prostorije..." });
    try {
      await archiveDiningAreaAction(clientId, area.id);
      const remaining = areas.filter((item) => item.id !== area.id);
      setAreas(remaining);
      setSelectedAreaId(remaining[0]?.id || "");
      setSelectedTableId(remaining[0]?.tables[0]?.id || "");
      setStatus({ tone: "success", text: "Prostorija je arhivirana." });
    } catch (error) {
      setStatus({ tone: "error", text: errorMessage(error) });
    }
  }

  function onPointerDown(event: React.PointerEvent<HTMLButtonElement>, table: FloorTable) {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      tableId: table.id,
      startX: event.clientX,
      startY: event.clientY,
      originalX: table.positionX,
      originalY: table.positionY
    };
    setSelectedTableId(table.id);
  }

  function onPointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    const canvas = canvasRef.current;
    if (!drag || !canvas) return;
    const table = area.tables.find((item) => item.id === drag.tableId);
    if (!table) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = area.canvasWidth / rect.width;
    const scaleY = area.canvasHeight / rect.height;
    updateTable(table.id, {
      positionX: clamp(drag.originalX + (event.clientX - drag.startX) * scaleX, 0, area.canvasWidth - table.width),
      positionY: clamp(drag.originalY + (event.clientY - drag.startY) * scaleY, 0, area.canvasHeight - table.height)
    });
  }

  function onPointerUp(event: React.PointerEvent<HTMLButtonElement>) {
    dragRef.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  }

  return (
    <div className="grid gap-4">
      <section className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
            {areas.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedAreaId(item.id);
                  setSelectedTableId(item.tables[0]?.id || "");
                }}
                className={`shrink-0 rounded-md px-3 py-2 text-sm font-semibold ${
                  item.id === area.id ? "bg-slate-950 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {item.name}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <span>{tableStats.tables} stolova</span>
            <span>·</span>
            <span>{tableStats.seats} mjesta</span>
          </div>
        </div>
        <AreaCreator
          value={newAreaName}
          onChange={setNewAreaName}
          onCreate={() => createArea()}
          busy={status.tone === "saving"}
        />
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_310px]">
        <section className="min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
            <div className="flex min-w-0 items-center gap-2">
              <input
                value={area.name}
                onChange={(event) => updateArea((current) => ({ ...current, name: event.target.value }))}
                className="h-9 min-w-0 max-w-56 rounded-md border border-slate-200 px-3 text-sm font-bold outline-none focus:ring-2 focus:ring-slate-300"
                aria-label="Naziv prostorije"
              />
              <button type="button" onClick={() => renameArea()} className="h-9 rounded-md border border-slate-200 px-3 text-xs font-semibold text-slate-700">
                Spremi naziv
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={addTable} className="flex h-9 items-center gap-2 rounded-md bg-slate-950 px-3 text-xs font-semibold text-white">
                <Plus className="h-4 w-4" />
                Dodaj stol
              </button>
              <button
                type="button"
                onClick={() => archiveArea()}
                disabled={areas.length <= 1}
                className="grid h-9 w-9 place-items-center rounded-md border border-red-200 text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
                title="Arhiviraj prostoriju"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="overflow-auto bg-slate-100 p-3 sm:p-5">
            <div
              ref={canvasRef}
              className="relative mx-auto min-w-[620px] overflow-hidden rounded-md border border-slate-300 bg-white shadow-inner"
              style={{
                aspectRatio: `${area.canvasWidth} / ${area.canvasHeight}`,
                maxWidth: `${area.canvasWidth}px`,
                backgroundImage:
                  "linear-gradient(to right, rgb(226 232 240 / .7) 1px, transparent 1px), linear-gradient(to bottom, rgb(226 232 240 / .7) 1px, transparent 1px)",
                backgroundSize: "28px 28px",
                touchAction: "none"
              }}
            >
              <div className="pointer-events-none absolute left-3 top-3 rounded bg-slate-950/75 px-2 py-1 text-[10px] font-bold uppercase text-white">
                {area.name}
              </div>
              {area.tables.map((table) => (
                <button
                  key={table.id}
                  type="button"
                  onPointerDown={(event) => onPointerDown(event, table)}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={() => { dragRef.current = null; }}
                  className={`absolute flex select-none flex-col items-center justify-center border-2 font-bold shadow-sm transition-[border-color,box-shadow,background-color] ${
                    table.shape === "ROUND" ? "rounded-full" : "rounded-md"
                  } ${
                    table.id === selectedTableId
                      ? "z-10 border-blue-600 bg-blue-50 text-blue-950 ring-4 ring-blue-200"
                      : table.isReservable
                        ? "border-emerald-400 bg-emerald-50 text-emerald-950 hover:border-emerald-600"
                        : "border-slate-400 bg-slate-100 text-slate-500"
                  }`}
                  style={{
                    left: `${(table.positionX / area.canvasWidth) * 100}%`,
                    top: `${(table.positionY / area.canvasHeight) * 100}%`,
                    width: `${(table.width / area.canvasWidth) * 100}%`,
                    height: `${(table.height / area.canvasHeight) * 100}%`,
                    transform: `rotate(${table.rotation}deg)`,
                    touchAction: "none"
                  }}
                  aria-label={`Stol ${table.name}, ${table.capacityMax} mjesta`}
                >
                  <span className="text-sm">{table.name}</span>
                  <span className="mt-0.5 text-[10px] font-semibold opacity-65">{table.capacityMax} mjesta</span>
                </button>
              ))}
              {!area.tables.length ? (
                <div className="absolute inset-0 grid place-items-center text-center">
                  <div>
                    <Grid2X2 className="mx-auto h-8 w-8 text-slate-300" />
                    <p className="mt-2 text-sm font-semibold text-slate-500">Prostor je prazan</p>
                    <p className="text-xs text-slate-400">Dodajte prvi stol i povucite ga na željeno mjesto.</p>
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
            <div className={`text-sm font-medium ${statusToneClass(status.tone)}`}>{status.text}</div>
            <button
              type="button"
              onClick={() => save()}
              disabled={status.tone === "saving"}
              className={`flex h-10 items-center gap-2 rounded-md px-4 text-sm font-semibold text-white transition ${
                status.tone === "success" ? "bg-emerald-600" : "bg-blue-600 hover:bg-blue-700"
              } disabled:cursor-wait disabled:opacity-60`}
            >
              <Save className="h-4 w-4" />
              {status.tone === "saving" ? "Spremanje..." : "Spremi tlocrt"}
            </button>
          </div>
        </section>

        <aside className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          {selectedTable ? (
            <div className="grid gap-4">
              <div>
                <div className="text-xs font-bold uppercase text-slate-400">Odabrani stol</div>
                <h2 className="mt-1 text-lg font-bold text-slate-950">Stol {selectedTable.name}</h2>
              </div>

              <LabeledInput
                label="Oznaka stola"
                value={selectedTable.name}
                onChange={(value) => updateTable(selectedTable.id, { name: value })}
              />

              <div className="grid grid-cols-2 gap-3">
                <NumberInput
                  label="Min. osoba"
                  value={selectedTable.capacityMin}
                  min={1}
                  max={selectedTable.capacityMax}
                  onChange={(value) => updateTable(selectedTable.id, { capacityMin: value })}
                />
                <NumberInput
                  label="Maks. osoba"
                  value={selectedTable.capacityMax}
                  min={selectedTable.capacityMin}
                  max={50}
                  onChange={(value) => updateTable(selectedTable.id, { capacityMax: value })}
                />
              </div>

              <div className="grid gap-2">
                <div className="text-sm font-medium text-slate-700">Oblik</div>
                <div className="grid grid-cols-2 gap-2">
                  <ShapeButton
                    active={selectedTable.shape === "RECTANGLE"}
                    icon={RectangleHorizontal}
                    label="Pravokutni"
                    onClick={() => updateTable(selectedTable.id, { shape: "RECTANGLE" })}
                  />
                  <ShapeButton
                    active={selectedTable.shape === "ROUND"}
                    icon={Circle}
                    label="Okrugli"
                    onClick={() => updateTable(selectedTable.id, { shape: "ROUND", height: selectedTable.width })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <NumberInput
                  label="Širina"
                  value={Math.round(selectedTable.width)}
                  min={60}
                  max={400}
                  onChange={(value) => updateTable(selectedTable.id, {
                    width: value,
                    ...(selectedTable.shape === "ROUND" ? { height: value } : {})
                  })}
                />
                <NumberInput
                  label="Visina"
                  value={Math.round(selectedTable.height)}
                  min={60}
                  max={300}
                  disabled={selectedTable.shape === "ROUND"}
                  onChange={(value) => updateTable(selectedTable.id, { height: value })}
                />
              </div>

              <label className="grid gap-2 text-sm font-medium text-slate-700">
                Rotacija: {Math.round(selectedTable.rotation)}°
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={5}
                  value={selectedTable.rotation}
                  onChange={(event) => updateTable(selectedTable.id, { rotation: Number(event.target.value) })}
                  className="w-full accent-blue-600"
                />
              </label>

              <label className="flex items-center justify-between gap-3 rounded-md border border-slate-200 p-3 text-sm font-medium text-slate-700">
                Dostupan za rezervacije
                <input
                  type="checkbox"
                  checked={selectedTable.isReservable}
                  onChange={(event) => updateTable(selectedTable.id, { isReservable: event.target.checked })}
                  className="h-4 w-4 accent-blue-600"
                />
              </label>

              <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-4">
                <button type="button" onClick={duplicateTable} className="flex items-center justify-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">
                  <Copy className="h-4 w-4" />
                  Dupliciraj
                </button>
                <button type="button" onClick={() => updateTable(selectedTable.id, { rotation: 0 })} className="flex items-center justify-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">
                  <RotateCcw className="h-4 w-4" />
                  Ispravi
                </button>
              </div>
              <button type="button" onClick={removeTable} className="flex items-center justify-center gap-2 rounded-md border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">
                <Trash2 className="h-4 w-4" />
                Ukloni stol
              </button>
            </div>
          ) : (
            <div className="grid min-h-72 place-items-center text-center">
              <div>
                <Grid2X2 className="mx-auto h-8 w-8 text-slate-300" />
                <h2 className="mt-3 font-bold text-slate-800">Odaberite stol</h2>
                <p className="mt-1 text-sm text-slate-500">Kliknite stol na tlocrtu ili dodajte novi.</p>
              </div>
            </div>
          )}
        </aside>
      </div>

      <CombinationManager
        clientId={clientId}
        area={area}
        combinations={combinations.filter((combination) => combination.areaId === area.id)}
        busy={status.tone === "saving"}
        onCreated={(combination) => {
          setCombinations((current) => [...current, combination]);
          setStatus({ tone: "success", text: "Kombinacija stolova je spremljena." });
        }}
        onDeleted={(combinationId) => {
          setCombinations((current) => current.filter((combination) => combination.id !== combinationId));
          setStatus({ tone: "success", text: "Kombinacija stolova je uklonjena." });
        }}
        onError={(message) => setStatus({ tone: "error", text: message })}
      />

      <p className="text-xs leading-5 text-slate-500">
        Prostorija {activeAreaIndex + 1} od {areas.length}. Uklonjeni stolovi arhiviraju se kako bi stare rezervacije ostale sačuvane.
      </p>
    </div>
  );
}

function CombinationManager({
  clientId,
  area,
  combinations,
  busy,
  onCreated,
  onDeleted,
  onError
}: {
  clientId: string;
  area: FloorArea;
  combinations: FloorCombination[];
  busy: boolean;
  onCreated: (combination: FloorCombination) => void;
  onDeleted: (combinationId: string) => void;
  onError: (message: string) => void;
}) {
  const persistedTables = area.tables.filter((table) => !table.id.startsWith("new-") && table.isReservable);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [capacityMin, setCapacityMin] = useState(4);
  const [capacityMax, setCapacityMax] = useState(8);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSelectedIds([]);
    setName("");
    setCapacityMin(4);
    setCapacityMax(8);
  }, [area.id]);

  function toggleTable(table: FloorTable) {
    setSelectedIds((current) => {
      const next = current.includes(table.id)
        ? current.filter((id) => id !== table.id)
        : [...current, table.id];
      const selected = persistedTables.filter((item) => next.includes(item.id));
      const total = selected.reduce((sum, item) => sum + item.capacityMax, 0);
      setName(selected.map((item) => item.name).join(" + "));
      setCapacityMax(Math.max(2, total));
      setCapacityMin(Math.max(2, total - 2));
      return next;
    });
  }

  async function createCombination() {
    setSaving(true);
    try {
      const created = await createTableCombinationAction(clientId, {
        name,
        tableIds: selectedIds,
        capacityMin,
        capacityMax
      }) as FloorCombination;
      onCreated(created);
      setSelectedIds([]);
      setName("");
      setCapacityMin(4);
      setCapacityMax(8);
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function removeCombination(combination: FloorCombination) {
    if (!window.confirm(`Ukloniti kombinaciju "${combination.name}"?`)) return;
    setSaving(true);
    try {
      await deleteTableCombinationAction(clientId, combination.id);
      onDeleted(combination.id);
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase text-blue-700">
            <Link2 className="h-3.5 w-3.5" />
            Spajanje stolova
          </div>
          <h2 className="mt-1 text-lg font-bold text-slate-950">{area.name}</h2>
          <p className="mt-1 text-sm text-slate-500">
            Definirajte kombinacije koje AI smije koristiti kada jedan stol nije dovoljan.
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
          {combinations.length} aktivnih kombinacija
        </span>
      </div>

      <div className="grid gap-5 p-4 xl:grid-cols-[minmax(0,1fr)_minmax(320px,.8fr)]">
        <div className="grid content-start gap-4">
          <div>
            <div className="mb-2 text-sm font-semibold text-slate-800">1. Odaberite stolove</div>
            <div className="flex flex-wrap gap-2">
              {persistedTables.map((table) => {
                const selected = selectedIds.includes(table.id);
                return (
                  <button
                    key={table.id}
                    type="button"
                    onClick={() => toggleTable(table)}
                    disabled={saving || busy}
                    className={`rounded-md border px-3 py-2 text-sm font-semibold transition ${
                      selected
                        ? "border-blue-600 bg-blue-600 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-blue-300"
                    }`}
                  >
                    Stol {table.name} · {table.capacityMax} mjesta
                  </button>
                );
              })}
            </div>
            {area.tables.some((table) => table.id.startsWith("new-")) ? (
              <p className="mt-2 text-xs font-medium text-amber-700">
                Novi stol prvo spremite u tlocrt, a zatim ga dodajte u kombinaciju.
              </p>
            ) : null}
            {!persistedTables.length ? (
              <p className="rounded-md border border-dashed border-slate-300 p-4 text-sm text-slate-500">
                U ovoj prostoriji još nema spremljenih stolova dostupnih za rezervacije.
              </p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_130px_130px]">
            <LabeledInput label="Naziv kombinacije" value={name} onChange={setName} />
            <NumberInput label="Min. osoba" value={capacityMin} min={2} max={capacityMax} onChange={setCapacityMin} />
            <NumberInput label="Maks. osoba" value={capacityMax} min={capacityMin} max={100} onChange={setCapacityMax} />
          </div>
          <button
            type="button"
            onClick={createCombination}
            disabled={saving || busy || selectedIds.length < 2 || !name.trim()}
            className="flex h-10 w-fit items-center gap-2 rounded-md bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Link2 className="h-4 w-4" />
            {saving ? "Spremanje..." : "Spremi kombinaciju"}
          </button>
        </div>

        <div className="grid content-start gap-2">
          <div className="mb-1 text-sm font-semibold text-slate-800">Aktivne kombinacije</div>
          {combinations.map((combination) => (
            <div key={combination.id} className="flex items-center gap-3 rounded-md border border-slate-200 p-3">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-blue-50 text-blue-700">
                <Link2 className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-slate-950">{combination.name}</div>
                <div className="mt-0.5 text-xs text-slate-500">
                  Stolovi {combination.tables.map((table) => table.name).join(" + ")} · {combination.capacityMin}-{combination.capacityMax} gostiju
                </div>
              </div>
              <button
                type="button"
                onClick={() => removeCombination(combination)}
                disabled={saving || busy}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-red-200 text-red-600 hover:bg-red-50"
                aria-label={`Ukloni kombinaciju ${combination.name}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          {!combinations.length ? (
            <div className="rounded-md border border-dashed border-slate-300 p-5 text-center">
              <Link2 className="mx-auto h-6 w-6 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-600">Nema kombinacija</p>
              <p className="mt-1 text-xs text-slate-500">AI će zasad koristiti samo pojedinačne stolove.</p>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function AreaCreator({
  value,
  onChange,
  onCreate,
  busy
}: {
  value: string;
  onChange: (value: string) => void;
  onCreate: () => void;
  busy: boolean;
}) {
  return (
    <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onCreate();
          }
        }}
        placeholder="Nova prostorija, npr. Terasa"
        className="h-9 min-w-56 flex-1 rounded-md border border-slate-200 px-3 text-sm outline-none focus:ring-2 focus:ring-slate-300"
      />
      <button
        type="button"
        onClick={onCreate}
        disabled={busy || !value.trim()}
        className="flex h-9 items-center gap-2 rounded-md border border-slate-200 px-3 text-xs font-semibold text-slate-700 disabled:opacity-50"
      >
        <Plus className="h-4 w-4" />
        Dodaj prostoriju
      </button>
    </div>
  );
}

function LabeledInput({
  label,
  value,
  onChange
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid gap-2 text-sm font-medium text-slate-700">
      {label}
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 rounded-md border border-slate-200 px-3 outline-none focus:ring-2 focus:ring-slate-300"
      />
    </label>
  );
}

function NumberInput({
  label,
  value,
  min,
  max,
  disabled,
  onChange
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <label className="grid gap-2 text-sm font-medium text-slate-700">
      {label}
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        disabled={disabled}
        onChange={(event) => onChange(clamp(Number(event.target.value), min, max))}
        className="h-10 min-w-0 rounded-md border border-slate-200 px-3 outline-none focus:ring-2 focus:ring-slate-300 disabled:bg-slate-100"
      />
    </label>
  );
}

function ShapeButton({
  active,
  icon: Icon,
  label,
  onClick
}: {
  active: boolean;
  icon: typeof Circle;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-10 items-center justify-center gap-2 rounded-md border text-xs font-semibold ${
        active ? "border-slate-950 bg-slate-950 text-white" : "border-slate-200 text-slate-600"
      }`}
    >
      <Icon className="h-4 w-4" />
      {label}
    </button>
  );
}

function nextTableName(tables: FloorTable[]) {
  let number = 1;
  const names = new Set(tables.map((table) => table.name.toLowerCase()));
  while (true) {
    const plain = String(number);
    const padded = plain.padStart(2, "0");
    if (!names.has(plain) && !names.has(padded) && !names.has(`stol ${plain}`)) return padded;
    number += 1;
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

function statusToneClass(tone: "idle" | "saving" | "success" | "error") {
  if (tone === "success") return "text-emerald-700";
  if (tone === "error") return "text-red-700";
  if (tone === "saving") return "text-blue-700";
  return "text-slate-500";
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Promjene nije moguće spremiti.";
}
