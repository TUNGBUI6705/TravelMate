export class ReportQueryBuilder {
  #params;

  constructor(current) {
    this.#params = new URLSearchParams(current);
  }

  withPeriod(from, to) {
    this.#set('from', from);
    this.#set('to', to);
    return this;
  }

  withFilters({ province, status, currency }) {
    this.#set('province', province);
    this.#set('status', status);
    this.#set('currency', currency);
    return this;
  }

  build() {
    return new URLSearchParams(this.#params);
  }

  #set(key, value) {
    if (value) this.#params.set(key, value);
    else this.#params.delete(key);
  }
}
