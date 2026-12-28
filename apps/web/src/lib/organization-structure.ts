export interface OrganizationPerson {
  id: string;
  fullName: string;
  title?: string;
  children: OrganizationPerson[];
}

// Source of truth: the org structure supplied by the BeamOptics team.
export const ORGANIZATION_STRUCTURE: OrganizationPerson[] = [
  {
    id: 'ritesh-rameshchandra-kothari',
    fullName: 'Ritesh Rameshchandra Kothari',
    title: 'CEO & Director',
    children: [
      {
        id: 'aashutosh-ramshanker-sharma',
        fullName: 'Aashutosh Ramshanker Sharma',
        children: [
          { id: 'angel-dcosta', fullName: 'Angel Dcosta', children: [] },
          { id: 'dyandev-nagare', fullName: 'Dyandev Nagare', children: [] },
          { id: 'gavin-mendonza', fullName: 'Gavin Mendonza', children: [] },
          { id: 'purvesh-konkar', fullName: 'Purvesh Konkar', children: [] },
          { id: 'shubham-nayak', fullName: 'Shubham Nayak', children: [] },
        ],
      },
      { id: 'chaitali', fullName: 'Chaitali', children: [] },
      {
        id: 'mallikarjun-s-m',
        fullName: 'Mallikarjun S M',
        title: 'Sr. Production Manager',
        children: [
          { id: 'kiran-bhandwalkar', fullName: 'Kiran Bhandwalkar', children: [] },
          { id: 'purvesh-k', fullName: 'Purvesh K', children: [] },
          { id: 'shradha-mohite', fullName: 'Shradha Mohite', children: [] },
          { id: 'siddhesh-phondke', fullName: 'Siddhesh Phondke', children: [] },
          { id: 'sunita-misal', fullName: 'Sunita Misal', children: [] },
        ],
      },
      { id: 'pravin-durge', fullName: 'Pravin Durge', children: [] },
      { id: 'raashid-syed', fullName: 'Raashid Syed', children: [] },
      { id: 'vishal-fale', fullName: 'Vishal Fale', children: [] },
      { id: 'yogesh-bhakare', fullName: 'Yogesh Bhakare', children: [] },
    ],
  },
];
