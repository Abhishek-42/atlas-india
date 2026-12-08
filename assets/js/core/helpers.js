'use strict';
const collection = features => ({ type: 'FeatureCollection', features });
const key = name => String(name).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
const slug = name => ({ 'orissa': 'odisha', 'uttaranchal': 'uttarakhand', 'nctofdelhi': 'delhi', 'andamannicobarislands': 'andaman-and-nicobar-islands', 'dadraandnagarhavelianddamananddiu': 'dadra-and-nagar-haveli-and-daman-and-diu' }[key(name)] || name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
