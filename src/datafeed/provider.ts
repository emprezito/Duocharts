import type {Candle} from '../types';
export interface MarketDataProvider {getCandles(symbol:string,resolution:string,from:number,to:number):Promise<Candle[]>;getSymbols():Promise<{symbol:string;description:string}[]>;}
/** Implement this adapter against your licensed provider. Enforce its display, redistribution, caching and retention terms. */
export class LicensedProviderAdapter implements MarketDataProvider {
  constructor(private readonly baseUrl:string, private readonly token:string){}
  async getCandles(symbol:string,resolution:string,from:number,to:number):Promise<Candle[]>{
    const r=await fetch(`${this.baseUrl}/candles?symbol=${encodeURIComponent(symbol)}&resolution=${encodeURIComponent(resolution)}&from=${from}&to=${to}`,{headers:{Authorization:`Bearer ${this.token}`}});
    if(!r.ok)throw new Error(`Market data request failed (${r.status})`);return r.json();
  }
  async getSymbols(){const r=await fetch(`${this.baseUrl}/symbols`,{headers:{Authorization:`Bearer ${this.token}`}});if(!r.ok)throw new Error('Symbol request failed');return r.json();}
}
