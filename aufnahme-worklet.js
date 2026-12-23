// Reicht den Mikrofonton in kleinen Stücken an die App weiter.
class Aufnahme extends AudioWorkletProcessor {
    constructor() { super(); this.puffer = new Float32Array(2048); this.n = 0; }
    process(ein) {
        const k = ein[0]?.[0];
        if (k) for (let i = 0; i < k.length; i++) {
            this.puffer[this.n++] = k[i];
            if (this.n === this.puffer.length) { this.port.postMessage(this.puffer); this.puffer = new Float32Array(2048); this.n = 0; }
        }
        return true;
    }
}
registerProcessor('aufnahme', Aufnahme);
