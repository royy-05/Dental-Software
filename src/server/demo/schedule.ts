/** Half-open UTC interval [start, end), matching Postgres tsrange(start, "end", '[)'). */
export interface Interval {
  start: number;
  end: number;
}

/**
 * Tracks occupied appointment intervals per provider, per operatory, and per patient
 * using half-open [start, end) comparison so inserts never violate overlap constraints.
 */
export class DemoSchedule {
  private readonly byProvider = new Map<string, Interval[]>();
  private readonly byOperatory = new Map<string, Interval[]>();
  private readonly byPatient = new Map<string, Interval[]>();

  static overlaps(a: Interval, b: Interval): boolean {
    return a.start < b.end && b.start < a.end;
  }

  private hasOverlap(map: Map<string, Interval[]>, key: string, interval: Interval): boolean {
    const list = map.get(key);
    if (!list) return false;
    for (const existing of list) {
      if (DemoSchedule.overlaps(existing, interval)) return true;
    }
    return false;
  }

  private push(map: Map<string, Interval[]>, key: string, interval: Interval): void {
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
    }
    list.push(interval);
  }

  isProviderFree(providerId: string, interval: Interval): boolean {
    return !this.hasOverlap(this.byProvider, providerId, interval);
  }

  isPatientFree(patientId: string, interval: Interval): boolean {
    return !this.hasOverlap(this.byPatient, patientId, interval);
  }

  findFreeOperatory(operatoryIds: readonly string[], interval: Interval, startIndex = 0): string | null {
    if (operatoryIds.length === 0) return null;
    for (let i = 0; i < operatoryIds.length; i++) {
      const opId = operatoryIds[(startIndex + i) % operatoryIds.length]!;
      if (!this.hasOverlap(this.byOperatory, opId, interval)) {
        return opId;
      }
    }
    return null;
  }

  reserve(opts: {
    providerId: string;
    operatoryId: string | null;
    patientId: string;
    startMs: number;
    endMs: number;
  }): void {
    if (opts.endMs <= opts.startMs) {
      throw new Error("Invalid appointment interval: end must be after start.");
    }
    const interval: Interval = { start: opts.startMs, end: opts.endMs };
    this.push(this.byProvider, opts.providerId, interval);
    this.push(this.byPatient, opts.patientId, interval);
    if (opts.operatoryId) {
      this.push(this.byOperatory, opts.operatoryId, interval);
    }
  }
}
