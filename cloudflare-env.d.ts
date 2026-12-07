declare namespace Cloudflare {
 interface Env {
  DB?:D1Database;
  BUCKET?:R2Bucket;
  ACCESS_TEAM_DOMAIN?:string;
  ACCESS_AUD?:string;
  HVB_BACKEND_URL?:string;
  HVB_BACKEND_TOKEN?:string;
 }
}
