const C={"Atlanta":[33.75,-84.39,-5,"ATL"],"Montreal":[45.5,-73.57,-5,"YUL"],"Tampa":[27.95,-82.46,-5,"TPA"],"New York":[40.71,-74.0,-5,"JFK"],"Toronto":[43.65,-79.38,-5,"YYZ"],"Chicago":[41.88,-87.63,-6,"ORD"],"Los Angeles":[34.05,-118.24,-8,"LAX"],"Miami":[25.76,-80.19,-5,"MIA"],"Boston":[42.36,-71.06,-5,"BOS"],"Dallas":[32.78,-96.8,-6,"DFW"],"Denver":[39.74,-104.99,-7,"DEN"],"Seattle":[47.6,-122.33,-8,"SEA"],"San Francisco":[37.77,-122.42,-8,"SFO"],"Vancouver":[49.28,-123.12,-8,"YVR"],"Washington DC":[38.9,-77.04,-5,"DCA"],"Houston":[29.76,-95.37,-6,"IAH"],"San Antonio":[29.42,-98.49,-6,"SAT"]};
const W=900,DAY=864e5;let H=560;
const SA="Sample Air",DA="Demo Airways",OK1="1 checked bag included.";
const sample=()=>({title:"Example ski trip",p:[{n:"You",c:"#ff7a66",e:"🧔"},{n:"Partner",c:"#4db4f5",e:"👩"}],
ev:[{n:"Ski week in Denver",d:"2027-02-06",e:"2027-02-13",m:"🏔️"}],l:[
{w:1,f:"Seattle",t:"Chicago",d:"2027-02-05",a:"2027-02-05",dt:"10:00",at:"16:00",al:SA,fn:"SA101",fare:"Standard",px:200,bk:"Booking 1",note:OK1,u:""},
{w:2,f:"Chicago",t:"Denver",d:"2027-02-06",a:"2027-02-06",dt:"09:00",at:"10:45",al:DA,fn:"DA202",fare:"Basic",px:150,bk:"Booking 2 (round trip, $300 for 2)",note:"Carry-on only.",u:""},
{w:2,f:"Denver",t:"Chicago",d:"2027-02-13",a:"2027-02-13",dt:"13:00",at:"16:30",al:DA,fn:"DA203",fare:"Basic",px:150,bk:"Booking 2 (round trip, $300 for 2)",note:"Carry-on only.",u:""},
{w:1,f:"Chicago",t:"Seattle",d:"2027-02-20",a:"2027-02-20",dt:"11:00",at:"13:30",al:SA,fn:"SA102",fare:"Standard",px:250,bk:"Booking 3",note:OK1,u:""}]});
