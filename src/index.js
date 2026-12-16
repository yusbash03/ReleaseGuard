
import Resolver from '@forge/resolver';

const resolver = new Resolver();

resolver.define('getHealth', async () => {
  return {
    success: true,
    application: 'ReleaseGuard AI',
    version: '0.1.0',
    environment: 'development',
    message: 'ReleaseGuard backend is connected.',
    timestamp: new Date().toISOString()
  };
});

export const handler = resolver.getDefinitions();



// import Resolver from '@forge/resolver';
// import api, { route } from '@forge/api';
// const resolver = new Resolver();

// resolver.define('fetchLabels', async (req) => {
//   const key = req.context.extension.issue.key;

//   const res = await api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=labels`);

//   const data = await res.json();

//   const label = data.fields.labels;
//   if (label == undefined) {
//     console.warn(`${key}: Failed to find labels`);
//     return [];
//   }

//   return label;
// });

// export const handler = resolver.getDefinitions();
