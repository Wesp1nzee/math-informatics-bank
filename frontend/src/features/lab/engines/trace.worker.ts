import { trace } from "./python";
self.onmessage = ({ data }) => self.postMessage(trace(data.code, data.stdin));
