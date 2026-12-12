// Fictional, versioned snapshots, not insurance guidance. Routing is separate
// from evaluation. No policy can select a more lenient extractor.
export const profiles = {
  northstar: {name:'Northstar Health', version:'2.1', region:'NY', axis:true, codes:['F84.0','F80.0']},
  harbor:    {name:'Harbor Health', version:'1.4', region:'NY', axis:false, codes:['F84.0','F80.0']},
};
export const types={plan:'Treatment plan', referral:'Referral', report:'Diagnostic report'};
export const demoRequest={patient:'Maya Chen', member:'NS-482719', service:'ABA therapy', asOf:'2026-12-11'};

export function route(profile,type) {
  if (!Object.hasOwn(profiles,profile) || !Object.hasOwn(types,type)) throw Error('Unknown policy route');
  const policy=profiles[profile];
  const shared=['patient','member','signature'];
  const branch=['diagnosis','expiration'];
  if (type==='plan' && policy.axis) branch.push('axis');
  if (type==='referral') branch.push('service');
  return {profile,policy,type,groups:[
    {name:'All documents',op:'AND',rules:shared},
    {name:types[type],op:'AND',rules:branch},
  ]};
}
