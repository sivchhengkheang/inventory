"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ExternalLink,
  MapPin,
  MoreHorizontal,
  Pencil,
  Plus,
  School,
  Search,
  Tag,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import {
  MobileCardList,
  MobileRecordCard,
} from "@/components/shared/mobile-record-card";
import {
  gridTableClassName,
  PageHeader,
  TableSection,
  rowActionClassName,
} from "@/components/shared/page-palette";
import {
  SortableTableHead,
  type SortDirection,
} from "@/components/shared/sortable-head";
import { StatusBadge } from "@/components/shared/status-badge";
import { StyledSelect } from "@/components/shared/styled-select";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCategoryLabel } from "@/lib/categories";
import { useStaffRole } from "@/components/layout/staff-role-provider";
import { cn } from "@/lib/utils";
import {
  ConfirmDeleteDialog,
  LookupTabPanel,
  type StockListLocationRow,
  type StockListLookupRow,
} from "@/modules/settings/components/stock-list-shared";
import {
  createLocationAction,
  deleteLocationAction,
  updateLocationAction,
} from "@/modules/settings/settings.actions";

type LocationsTabKey = "locations" | "types";

export function LocationsView({
  locations,
  locationTypes,
  initialTab,
  initialCreate,
}: {
  locations: StockListLocationRow[];
  locationTypes: StockListLookupRow[];
  initialTab?: string;
  initialCreate?: string;
}) {
  const router = useRouter();
  const { canManageInventory } = useStaffRole();
  const [pending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<LocationsTabKey>(
    initialTab === "types" || initialTab === "location-types"
      ? "types"
      : "locations"
  );

  const [query, setQuery] = useState("");
  const [sortField, setSortField] = useState<"name" | "stock" | null>(null);
  const [sortDir, setSortDir] = useState<SortDirection>("asc");

  const startSchoolCreate = initialCreate === "school";
  const [locDialogOpen, setLocDialogOpen] = useState(startSchoolCreate);
  const [editingLocation, setEditingLocation] =
    useState<StockListLocationRow | null>(null);
  const [deletingLocation, setDeletingLocation] =
    useState<StockListLocationRow | null>(null);
  const [locName, setLocName] = useState("");
  const [locType, setLocType] = useState(
    startSchoolCreate ? "SCHOOL_LAB" : "HQ_STOCK",
  );
  const [locMapUrl, setLocMapUrl] = useState("");
  const [locSchoolName, setLocSchoolName] = useState("");
  const [locProvince, setLocProvince] = useState("");
  const [locFocalPerson, setLocFocalPerson] = useState("");
  const [locPhone, setLocPhone] = useState("");
  const [locInitialLabName, setLocInitialLabName] = useState("Computer Lab 1");

  function refreshAll() {
    router.refresh();
  }

  function toggleSort(field: "name" | "stock") {
    if (sortField === field) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  }

  const locationTypeSelectOptions = (() => {
    const map = new Map<string, { value: string; label: string }>();
    for (const lt of locationTypes) {
      map.set(lt.code, { value: lt.code, label: lt.label });
    }
    if (locType && !map.has(locType)) {
      map.set(locType, {
        value: locType,
        label: formatCategoryLabel(locType),
      });
    }
    return Array.from(map.values());
  })();

  const typeLabelByCode = new Map(
    locationTypes.map((lt) => [lt.code, lt.label] as const)
  );

  const isSchoolLocationForm =
    locType === "SCHOOL_LAB" || Boolean(editingLocation?.school);

  const filteredLocations = locations
    .filter((loc) => {
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return (
        loc.name.toLowerCase().includes(q) ||
        (loc.school?.name ?? "").toLowerCase().includes(q) ||
        (loc.school?.province ?? "").toLowerCase().includes(q) ||
        (loc.school?.focalPerson ?? "").toLowerCase().includes(q) ||
        (loc.typeLabel || typeLabelByCode.get(loc.type) || loc.type)
          .toLowerCase()
          .includes(q)
      );
    })
    .sort((a, b) => {
      if (!sortField) return 0;
      const mult = sortDir === "asc" ? 1 : -1;
      if (sortField === "name") {
        const aName = a.school?.name ?? a.name;
        const bName = b.school?.name ?? b.name;
        return aName.localeCompare(bName) * mult;
      }
      return (a.stockQuantity - b.stockQuantity) * mult;
    });

  function openNewLocationDialog() {
    setEditingLocation(null);
    setLocName("");
    setLocType(locationTypes[0]?.code ?? "HQ_STOCK");
    setLocMapUrl("");
    setLocSchoolName("");
    setLocProvince("");
    setLocFocalPerson("");
    setLocPhone("");
    setLocInitialLabName("Computer Lab 1");
    setLocDialogOpen(true);
  }

  function openEditLocationDialog(loc: StockListLocationRow) {
    setEditingLocation(loc);
    setLocName(loc.name);
    const matchingType = locationTypes.find(
      (lt) =>
        (loc.typeLabel &&
          lt.label.toLowerCase() === loc.typeLabel.toLowerCase()) ||
        (!loc.typeLabel && lt.code === loc.type)
    );
    setLocType(matchingType?.code ?? loc.type);
    setLocMapUrl(loc.mapUrl ?? "");
    setLocSchoolName(
      loc.school?.name ?? (loc.type === "SCHOOL_LAB" ? loc.name : "")
    );
    setLocProvince(loc.school?.province ?? "");
    setLocFocalPerson(loc.school?.focalPerson ?? "");
    setLocPhone(loc.school?.phone ?? "");
    setLocInitialLabName(loc.name);
    setLocDialogOpen(true);
  }

  function handleSaveLocation(e: FormEvent) {
    e.preventDefault();
    const selectedType = locationTypes.find((lt) => lt.code === locType);
    const isSchoolType =
      locType === "SCHOOL_LAB" || Boolean(editingLocation?.school);

    startTransition(async () => {
      const res = editingLocation
        ? await updateLocationAction({
            id: editingLocation.id,
            name: locName,
            type: editingLocation.isSystem ? undefined : locType,
            typeLabel: editingLocation.isSystem
              ? undefined
              : selectedType?.label ?? null,
            mapUrl: locMapUrl || null,
            ...(isSchoolType
              ? {
                  schoolName: locSchoolName || locName,
                  province: locProvince || null,
                  focalPerson: locFocalPerson || null,
                  phone: locPhone || null,
                }
              : {}),
          })
        : await createLocationAction({
            name: locName,
            type: locType,
            typeLabel: selectedType?.label ?? null,
            mapUrl: locMapUrl || null,
            ...(locType === "SCHOOL_LAB"
              ? {
                  province: locProvince || null,
                  focalPerson: locFocalPerson || null,
                  phone: locPhone || null,
                  initialLabName: locInitialLabName || "Computer Lab 1",
                }
              : {}),
          });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        editingLocation
          ? "Location updated"
          : locType === "SCHOOL_LAB"
            ? "School & lab added"
            : "Location added"
      );
      setLocDialogOpen(false);
      refreshAll();
    });
  }

  function confirmDeleteLocation() {
    if (!deletingLocation) return;
    const target = deletingLocation;
    if (target.isSystem) {
      toast.error("System locations cannot be deleted");
      setDeletingLocation(null);
      return;
    }
    startTransition(async () => {
      const res = await deleteLocationAction({
        id: target.id,
        force: !target.canDelete,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Location "${target.name}" removed`);
      setDeletingLocation(null);
      refreshAll();
    });
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-2.5 md:space-y-4">
      <PageHeader
        title="Locations"
        actions={
          <>
            {activeTab === "locations" ? (
              <Button
                type="button"
                size="sm"
                className="h-8.5 gap-1 rounded-xl px-3 text-[12px] font-medium shadow-xs md:hidden"
                disabled={!canManageInventory}
                title={
                  !canManageInventory
                    ? "Admin or Warehouse role required"
                    : undefined
                }
                onClick={openNewLocationDialog}
              >
                <Plus className="h-3.5 w-3.5" />
                Location
              </Button>
            ) : null}
            <Link
              href="/schools"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "hidden h-8.5 gap-1.5 rounded-lg border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 shadow-none hover:bg-slate-50 md:inline-flex"
              )}
            >
              <School className="h-3.5 w-3.5" />
              Go to Schools
            </Link>
          </>
        }
      />

      <Tabs
        value={activeTab}
        onValueChange={(next) => {
          const tab = next as LocationsTabKey;
          setActiveTab(tab);
          if (typeof window !== "undefined") {
            const url = new URL(window.location.href);
            if (tab === "locations") url.searchParams.delete("tab");
            else url.searchParams.set("tab", tab);
            window.history.replaceState(null, "", url.toString());
          }
        }}
        className="space-y-3"
      >
        <TabsList>
          <TabsTrigger value="locations">
            <MapPin className="h-3.5 w-3.5" />
            Locations
          </TabsTrigger>
          <TabsTrigger value="types">
            <Tag className="h-3.5 w-3.5" />
            Location Types
          </TabsTrigger>
        </TabsList>

        <TabsContent value="locations">
          <TableSection
            commandBar={
              <>
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                  <Button
                    type="button"
                    size="sm"
                    className="hidden h-9 px-4 text-[13px] md:inline-flex"
                    disabled={!canManageInventory}
                    title={
                      !canManageInventory
                        ? "Admin or Warehouse role required"
                        : undefined
                    }
                    onClick={openNewLocationDialog}
                  >
                    <Plus className="h-4 w-4" />
                    New Location
                  </Button>
                  <div className="relative w-full sm:w-64">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <Input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search locations..."
                      className="h-9 pl-8 text-xs"
                    />
                  </div>
                </div>
                <span className="text-[13px] text-slate-500">
                  <strong className="font-mono font-medium text-slate-700">
                    {filteredLocations.length}
                  </strong>{" "}
                  locations
                </span>
              </>
            }
          >
            {filteredLocations.length === 0 ? (
              <div className="p-4">
                <EmptyState icon={MapPin} title="No matching locations" />
              </div>
            ) : (
              <>
                <MobileCardList>
                  {filteredLocations.map((loc) => (
                    <MobileRecordCard key={`m-loc-${loc.id}`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            {loc.school ? (
                              <Link
                                href={`/schools/${loc.school.id}`}
                                className="truncate text-[13px] font-semibold text-sky-700 hover:underline"
                              >
                                {loc.school.name}
                              </Link>
                            ) : (
                              <p className="truncate text-[13px] font-semibold text-slate-900">
                                {loc.name}
                              </p>
                            )}
                            <StatusBadge
                              value={loc.type}
                              label={loc.typeLabel || typeLabelByCode.get(loc.type)}
                              className="shrink-0"
                            />
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 text-[10.5px] text-slate-500">
                            {loc.school ? (
                              <span className="truncate">{loc.name}</span>
                            ) : null}
                            <span className="font-mono font-semibold text-slate-700 tabular-nums">
                              {loc.stockQuantity} in stock
                            </span>
                            {loc.mapUrl ? (
                              <a
                                href={loc.mapUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 font-medium text-emerald-700"
                              >
                                <MapPin className="h-2.5 w-2.5" />
                                Map
                              </a>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Edit ${loc.name}`}
                            disabled={pending || !canManageInventory}
                            onClick={() => openEditLocationDialog(loc)}
                            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-600 transition-colors active:bg-slate-100 disabled:opacity-40"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${loc.name}`}
                            disabled={pending || !canManageInventory}
                            onClick={() => setDeletingLocation(loc)}
                            className="flex h-8 w-8 items-center justify-center rounded-full text-rose-500 transition-colors active:bg-rose-50 disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </MobileRecordCard>
                  ))}
                </MobileCardList>
                <div className="hidden md:block">
                <Table compact className={gridTableClassName}>
                    <TableHeader>
                      <TableRow className="h-8.5 bg-transparent">
                        <SortableTableHead
                          label="Name"
                          active={sortField === "name"}
                          direction={sortDir}
                          onSort={() => toggleSort("name")}
                          className="w-[28%]"
                        />
                        <TableHead className="w-[15%]">Type</TableHead>
                        <TableHead className="w-[18%]">Google Map</TableHead>
                        <TableHead className="w-[12%]">Scope</TableHead>
                        <SortableTableHead
                          label="Stock"
                          active={sortField === "stock"}
                          direction={sortDir}
                          onSort={() => toggleSort("stock")}
                          className="w-[12%]"
                        />
                        <TableHead className="w-[15%] text-right">
                          Action
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredLocations.map((loc) => (
                        <TableRow key={loc.id} className="text-xs">
                          <TableCell
                            title={
                              loc.school
                                ? `${loc.school.name} · ${loc.name}`
                                : loc.name
                            }
                          >
                            {loc.school ? (
                              <div className="min-w-0">
                                <Link
                                  href={`/schools/${loc.school.id}`}
                                  className="block truncate font-semibold text-slate-900 hover:text-sky-700 hover:underline"
                                >
                                  {loc.school.name}
                                </Link>
                                <div className="truncate text-[11px] text-slate-500">
                                  {[
                                    loc.name,
                                    loc.school.province,
                                    loc.school.focalPerson,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </div>
                              </div>
                            ) : (
                              <span className="block truncate font-semibold text-slate-900">
                                {loc.name}
                              </span>
                            )}
                          </TableCell>
                          <TableCell>
                            <StatusBadge
                              value={loc.type}
                              label={loc.typeLabel || typeLabelByCode.get(loc.type)}
                            />
                          </TableCell>
                          <TableCell>
                            {loc.mapUrl ? (
                              <a
                                href={loc.mapUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200/75 hover:bg-emerald-100/80"
                              >
                                <MapPin className="h-3 w-3" />
                                Open Map
                                <ExternalLink className="h-2.5 w-2.5 opacity-70" />
                              </a>
                            ) : (
                              <button
                                type="button"
                                disabled={!canManageInventory}
                                title={
                                  !canManageInventory
                                    ? "Manager or Admin access required"
                                    : undefined
                                }
                                onClick={() => openEditLocationDialog(loc)}
                                className="inline-flex h-7 items-center gap-1 rounded-full border border-dashed border-slate-200 px-2.5 text-[11px] text-slate-400 hover:border-sky-300 hover:text-sky-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-slate-200 disabled:hover:text-slate-400"
                              >
                                <Plus className="h-3 w-3" />
                                Add Map URL
                              </button>
                            )}
                          </TableCell>
                          <TableCell className="text-slate-500">
                            {loc.isSystem ? "System" : "Custom"}
                          </TableCell>
                          <TableCell className="font-mono tabular-nums text-slate-700">
                            {loc.stockQuantity}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                className={rowActionClassName}
                                disabled={pending || !canManageInventory}
                                title={
                                  !canManageInventory
                                    ? "Manager or Admin access required"
                                    : undefined
                                }
                                onClick={() => openEditLocationDialog(loc)}
                              >
                                <Pencil className="h-3 w-3" />
                                Edit
                              </button>
                              <DropdownMenu>
                                <DropdownMenuTrigger
                                  aria-label={`More actions for ${loc.name}`}
                                  className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-full text-slate-400 opacity-75 transition-all hover:bg-slate-100 hover:text-slate-700 group-hover/row:opacity-100 data-popup-open:bg-slate-100 data-popup-open:opacity-100"
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-40">
                                  {loc.school ? (
                                    <>
                                      <DropdownMenuItem className="p-0 text-xs">
                                        <Link
                                          href={`/schools/${loc.school.id}`}
                                          className="flex w-full items-center gap-1.5 px-2 py-1.5"
                                        >
                                          <ExternalLink className="h-3.5 w-3.5" />
                                          Open School
                                        </Link>
                                      </DropdownMenuItem>
                                      <DropdownMenuSeparator />
                                    </>
                                  ) : null}
                                  <DropdownMenuItem
                                    variant="destructive"
                                    disabled={!canManageInventory}
                                    title={
                                      !canManageInventory
                                        ? "Manager or Admin access required"
                                        : undefined
                                    }
                                    onClick={() => setDeletingLocation(loc)}
                                    className="text-xs"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Delete
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </TableSection>
        </TabsContent>

        <TabsContent value="types">
          <LookupTabPanel
            kind="LOCATION_TYPE"
            singularLabel="Location Type"
            placeholder="e.g. Showroom, Office Room, Branch..."
            usageColumnLabel="Used By Locations"
            rows={locationTypes}
            onMutated={refreshAll}
          />
        </TabsContent>
      </Tabs>

      <Dialog open={locDialogOpen} onOpenChange={setLocDialogOpen}>
        <DialogContent className={isSchoolLocationForm ? "sm:max-w-lg" : undefined}>
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2 pr-6 text-sm">
              <span>
                {editingLocation
                  ? isSchoolLocationForm
                    ? "Edit School & Lab"
                    : "Edit Location"
                  : isSchoolLocationForm
                    ? "New School & Lab"
                    : "New Location"}
              </span>
              {editingLocation?.school ? (
                <Link
                  href={`/schools/${editingLocation.school.id}`}
                  onClick={() => setLocDialogOpen(false)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline"
                >
                  Open School Page
                  <ExternalLink className="h-3 w-3" />
                </Link>
              ) : null}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveLocation} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Type</Label>
              <StyledSelect
                value={locType}
                disabled={Boolean(editingLocation?.isSystem)}
                onValueChange={setLocType}
                options={locationTypeSelectOptions}
              />
            </div>

            {editingLocation && isSchoolLocationForm ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">School Name *</Label>
                  <Input
                    required
                    value={locSchoolName}
                    onChange={(e) => setLocSchoolName(e.target.value)}
                    placeholder="e.g. Hun Sen Saang High School"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Lab Name *</Label>
                  <Input
                    required
                    value={locName}
                    onChange={(e) => setLocName(e.target.value)}
                    placeholder="Computer Lab 1"
                    className="h-9 text-xs"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <Label className="text-xs">
                  {isSchoolLocationForm ? "School Name *" : "Name *"}
                </Label>
                <Input
                  required
                  value={locName}
                  onChange={(e) => setLocName(e.target.value)}
                  placeholder={
                    isSchoolLocationForm
                      ? "e.g. Hun Sen Saang High School"
                      : "e.g. KOOMPI Office"
                  }
                  className="h-9 text-xs"
                />
              </div>
            )}

            {isSchoolLocationForm ? (
              <>
                <div
                  className={cn(
                    "grid gap-3",
                    editingLocation ? "sm:grid-cols-1" : "sm:grid-cols-2"
                  )}
                >
                  <div className="space-y-1">
                    <Label className="text-xs">Province</Label>
                    <Input
                      value={locProvince}
                      onChange={(e) => setLocProvince(e.target.value)}
                      placeholder="e.g. Kandal"
                      className="h-9 text-xs"
                    />
                  </div>
                  {!editingLocation ? (
                    <div className="space-y-1">
                      <Label className="text-xs">First Lab Name</Label>
                      <Input
                        value={locInitialLabName}
                        onChange={(e) => setLocInitialLabName(e.target.value)}
                        placeholder="Computer Lab 1"
                        className="h-9 text-xs"
                      />
                    </div>
                  ) : null}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Contact Person</Label>
                    <Input
                      value={locFocalPerson}
                      onChange={(e) => setLocFocalPerson(e.target.value)}
                      placeholder="IT Teacher / Principal"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Phone</Label>
                    <Input
                      value={locPhone}
                      onChange={(e) => setLocPhone(e.target.value)}
                      placeholder="012 345 678"
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
              </>
            ) : null}

            <div className="space-y-1">
              <Label htmlFor="location-map-url" className="text-xs">
                Google Maps URL (Optional)
              </Label>
              <Input
                id="location-map-url"
                type="url"
                value={locMapUrl}
                onChange={(e) => setLocMapUrl(e.target.value)}
                placeholder="https://maps.google.com/?q=..."
                className="h-9 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-4 text-xs"
                onClick={() => setLocDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-9 px-4 text-xs"
                disabled={pending}
              >
                {editingLocation
                  ? "Save Changes"
                  : isSchoolLocationForm
                    ? "Add School & Lab"
                    : "Add Location"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={Boolean(deletingLocation)}
        title="Delete Location"
        targetName={deletingLocation?.name ?? ""}
        warning={
          deletingLocation &&
          (deletingLocation.isSystem || !deletingLocation.canDelete)
            ? `This is a default location or has stock (${deletingLocation.stockQuantity} in stock) or lab/history links. Deleting it removes the location and clears its links.`
            : undefined
        }
        confirmLabel="Delete Location"
        pending={pending}
        onClose={() => setDeletingLocation(null)}
        onConfirm={confirmDeleteLocation}
      />
    </div>
  );
}
