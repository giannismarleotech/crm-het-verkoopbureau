declare namespace Cloudflare {
 interface Env {
  DB?:D1Database;
  BUCKET?:R2Bucket;
  HVB_AUTH_URL?:string;
  HVB_AUTH_KEY?:string;
  HVB_BACKEND_URL?:string;
  HVB_BACKEND_TOKEN?:string;
 }
}
