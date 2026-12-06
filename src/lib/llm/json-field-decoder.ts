import "server-only";

export class JsonFieldTextDecoder {
  private source = "";
  private index = 0;
  private fieldStart = -1;
  private complete = false;
  append(chunk: string) {
    this.source += chunk;
    if (this.complete) return "";
    if (this.fieldStart < 0) {
      const match = /\"reply\"\s*:\s*\"/.exec(this.source);
      if (!match) return "";
      this.fieldStart = match.index + match[0].length;
      this.index = this.fieldStart;
    }
    let output = "";
    while (this.index < this.source.length) {
      const character = this.source[this.index++];
      if (character === '"') {
        this.complete = true;
        break;
      }
      if (character !== "\\") {
        output += character;
        continue;
      }
      if (this.index >= this.source.length) {
        this.index--;
        break;
      }
      const escape = this.source[this.index++];
      const escaped: Record<string, string> = {
        '"': '"',
        "\\": "\\",
        "/": "/",
        b: "\b",
        f: "\f",
        n: "\n",
        r: "\r",
        t: "\t",
      };
      if (escape === "u") {
        if (this.source.length - this.index < 4) {
          this.index -= 2;
          break;
        }
        const hex = this.source.slice(this.index, this.index + 4);
        if (!/^[\da-f]{4}$/i.test(hex)) {
          output += "u";
          continue;
        }
        output += String.fromCharCode(parseInt(hex, 16));
        this.index += 4;
      } else output += escaped[escape] ?? escape;
    }
    return output;
  }
  reset() {
    this.source = "";
    this.index = 0;
    this.fieldStart = -1;
    this.complete = false;
  }
}
